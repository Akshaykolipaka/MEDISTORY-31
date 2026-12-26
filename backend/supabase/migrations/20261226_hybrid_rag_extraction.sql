-- Hybrid structured RAG + richer extraction fields.
-- Safe to re-run. Does not drop existing clinical data.

ALTER TABLE public.medical_facts
    ADD COLUMN IF NOT EXISTS affected_body_parts text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.medical_facts
    ADD COLUMN IF NOT EXISTS reference_range text;
ALTER TABLE public.medical_facts
    ADD COLUMN IF NOT EXISTS abnormal_flag text;
ALTER TABLE public.medical_facts
    ADD COLUMN IF NOT EXISTS numeric_value double precision;
ALTER TABLE public.medical_facts
    ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE public.medical_facts
    ADD COLUMN IF NOT EXISTS end_date date;

ALTER TABLE public.medical_documents
    ADD COLUMN IF NOT EXISTS document_summary text;
ALTER TABLE public.medical_documents
    ADD COLUMN IF NOT EXISTS affected_body_parts text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.medical_documents
    ADD COLUMN IF NOT EXISTS diseases text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.document_pages
    ADD COLUMN IF NOT EXISTS text_tsv tsvector
    GENERATED ALWAYS AS (to_tsvector('english', coalesce(text, ''))) STORED;

CREATE INDEX IF NOT EXISTS idx_document_pages_tsv
    ON public.document_pages USING GIN (text_tsv);
CREATE INDEX IF NOT EXISTS idx_facts_body_parts
    ON public.medical_facts USING GIN (affected_body_parts);
CREATE INDEX IF NOT EXISTS idx_docs_body_parts
    ON public.medical_documents USING GIN (affected_body_parts);
CREATE INDEX IF NOT EXISTS idx_facts_numeric_lab
    ON public.medical_facts (patient_id, category, event_date)
    WHERE category IN ('lab', 'observation');

CREATE TABLE IF NOT EXISTS public.document_chunks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    document_id uuid NOT NULL REFERENCES public.medical_documents(id) ON DELETE CASCADE,
    page_number integer NOT NULL DEFAULT 1,
    chunk_index integer NOT NULL DEFAULT 0,
    chunk_kind text NOT NULL DEFAULT 'page',
    text text NOT NULL DEFAULT '',
    text_tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(text, ''))) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_chunks_patient_id
    ON public.document_chunks (patient_id);
CREATE INDEX IF NOT EXISTS idx_chunks_document_id
    ON public.document_chunks (document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_tsv
    ON public.document_chunks USING GIN (text_tsv);

ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE VIEW public.medical_timeline
WITH (security_invoker = true) AS
SELECT
    'fact'::text AS entry_type,
    f.id AS id,
    f.patient_id,
    f.document_id,
    d.filename AS document_filename,
    d.hospital_name,
    f.visit_id,
    f.category::text AS category,
    f.name,
    f.normalized_name,
    f.value,
    f.unit,
    f.dosage,
    f.frequency,
    f.event_date,
    f.date_precision::text AS date_precision,
    f.source_page,
    f.source_text,
    f.source_text_matched,
    f.bbox,
    f.confidence::text AS confidence,
    f.verification_status::text AS verification_status,
    f.created_at,
    f.affected_body_parts,
    f.reference_range,
    f.abnormal_flag,
    f.numeric_value,
    f.start_date,
    f.end_date
FROM public.medical_facts f
JOIN public.medical_documents d ON d.id = f.document_id
UNION ALL
SELECT
    'visit'::text AS entry_type,
    v.id AS id,
    v.patient_id,
    v.document_id,
    d.filename AS document_filename,
    COALESCE(v.hospital_name, d.hospital_name) AS hospital_name,
    v.id AS visit_id,
    'hospital_visit'::text AS category,
    INITCAP(v.visit_type::text) || ' Visit' AS name,
    v.visit_type::text AS normalized_name,
    NULL::text AS value,
    NULL::text AS unit,
    NULL::text AS dosage,
    NULL::text AS frequency,
    v.visit_date AS event_date,
    v.date_precision::text AS date_precision,
    1 AS source_page,
    COALESCE(v.hospital_name, d.filename) AS source_text,
    true AS source_text_matched,
    NULL::jsonb AS bbox,
    'high'::text AS confidence,
    'unverified'::text AS verification_status,
    v.created_at,
    COALESCE(d.affected_body_parts, '{}'::text[]) AS affected_body_parts,
    NULL::text AS reference_range,
    NULL::text AS abnormal_flag,
    NULL::double precision AS numeric_value,
    NULL::date AS start_date,
    NULL::date AS end_date
FROM public.medical_visits v
JOIN public.medical_documents d ON d.id = v.document_id;

CREATE OR REPLACE FUNCTION public.search_patient_document_chunks(
    p_patient_id uuid,
    p_query text,
    p_limit integer DEFAULT 12
)
RETURNS TABLE (
    id uuid,
    document_id uuid,
    page_number integer,
    chunk_index integer,
    chunk_kind text,
    text text,
    rank real
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
    SELECT
        c.id,
        c.document_id,
        c.page_number,
        c.chunk_index,
        c.chunk_kind,
        c.text,
        ts_rank_cd(c.text_tsv, websearch_to_tsquery('english', COALESCE(p_query, ''))) AS rank
    FROM public.document_chunks c
    WHERE c.patient_id = p_patient_id
      AND COALESCE(p_query, '') <> ''
      AND c.text_tsv @@ websearch_to_tsquery('english', p_query)
    ORDER BY rank DESC, c.page_number ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 12), 40));
$$;

CREATE OR REPLACE FUNCTION public.commit_document_extraction(
    p_document_id uuid,
    p_patient_id uuid,
    p_pages jsonb,
    p_visits jsonb,
    p_facts jsonb,
    p_document_update jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    page_row jsonb;
    visit_row jsonb;
    fact_row jsonb;
    inserted_visit_id uuid;
    updated_doc jsonb;
BEGIN
    DELETE FROM public.medical_facts WHERE document_id = p_document_id;
    DELETE FROM public.medical_visits WHERE document_id = p_document_id;
    DELETE FROM public.document_pages WHERE document_id = p_document_id;

    FOR page_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_pages, '[]'::jsonb))
    LOOP
        INSERT INTO public.document_pages (document_id, page_number, text, extraction_method)
        VALUES (
            p_document_id,
            COALESCE((page_row->>'page_number')::integer, 1),
            COALESCE(page_row->>'text', ''),
            COALESCE(page_row->>'extraction_method', 'text')::extraction_method_type
        );
    END LOOP;

    inserted_visit_id := NULL;
    FOR visit_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_visits, '[]'::jsonb))
    LOOP
        INSERT INTO public.medical_visits (
            patient_id, document_id, hospital_name, visit_type, visit_date, date_precision
        ) VALUES (
            p_patient_id,
            p_document_id,
            visit_row->>'hospital_name',
            COALESCE(visit_row->>'visit_type', 'unknown')::visit_type_enum,
            NULLIF(visit_row->>'visit_date', '')::date,
            COALESCE(visit_row->>'date_precision', 'unknown')::date_precision_enum
        )
        RETURNING id INTO inserted_visit_id;
    END LOOP;

    FOR fact_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_facts, '[]'::jsonb))
    LOOP
        INSERT INTO public.medical_facts (
            patient_id, document_id, visit_id, category, name, normalized_name, value, unit,
            dosage, frequency, event_date, date_precision, source_page, source_text,
            source_text_matched, bbox, confidence, verification_status,
            affected_body_parts, reference_range, abnormal_flag, numeric_value, start_date, end_date
        ) VALUES (
            p_patient_id,
            p_document_id,
            inserted_visit_id,
            (fact_row->>'category')::fact_category_enum,
            fact_row->>'name',
            fact_row->>'normalized_name',
            fact_row->>'value',
            fact_row->>'unit',
            fact_row->>'dosage',
            fact_row->>'frequency',
            NULLIF(fact_row->>'event_date', '')::date,
            COALESCE(fact_row->>'date_precision', 'unknown')::date_precision_enum,
            COALESCE((fact_row->>'source_page')::integer, 1),
            COALESCE(fact_row->>'source_text', ''),
            COALESCE((fact_row->>'source_text_matched')::boolean, false),
            fact_row->'bbox',
            COALESCE(fact_row->>'confidence', 'medium')::confidence_enum,
            COALESCE(fact_row->>'verification_status', 'unverified')::verification_status_enum,
            COALESCE(
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(fact_row->'affected_body_parts', '[]'::jsonb))),
                '{}'::text[]
            ),
            fact_row->>'reference_range',
            fact_row->>'abnormal_flag',
            NULLIF(fact_row->>'numeric_value', '')::double precision,
            NULLIF(fact_row->>'start_date', '')::date,
            NULLIF(fact_row->>'end_date', '')::date
        );
    END LOOP;

    UPDATE public.medical_documents
    SET
        doc_type = COALESCE(p_document_update->>'doc_type', doc_type),
        hospital_name = COALESCE(p_document_update->>'hospital_name', hospital_name),
        document_date = COALESCE(NULLIF(p_document_update->>'document_date', '')::date, document_date),
        document_summary = COALESCE(p_document_update->>'document_summary', document_summary),
        diseases = COALESCE(
            ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_document_update->'diseases', '[]'::jsonb))),
            diseases
        ),
        affected_body_parts = COALESCE(
            ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_document_update->'affected_body_parts', '[]'::jsonb))),
            affected_body_parts
        ),
        processing_status = 'done',
        error_message = NULL
    WHERE id = p_document_id
    RETURNING to_jsonb(medical_documents.*) INTO updated_doc;

    RETURN jsonb_build_object(
        'document', updated_doc,
        'facts_count', jsonb_array_length(COALESCE(p_facts, '[]'::jsonb)),
        'visits_count', jsonb_array_length(COALESCE(p_visits, '[]'::jsonb))
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_patient_document_chunks(uuid, text, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.commit_document_extraction(uuid, uuid, jsonb, jsonb, jsonb, jsonb) TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_chunks TO service_role;
