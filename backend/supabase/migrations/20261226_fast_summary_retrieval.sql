-- Fast stored-summary retrieval and identity-warning persistence.
-- Safe to re-run. Does not drop clinical data.
-- Apply in the Supabase SQL editor if this file has not already been run.

CREATE INDEX IF NOT EXISTS idx_summaries_patient_kind_generated
    ON public.patient_summaries (patient_id, kind, generated_at DESC);

CREATE INDEX IF NOT EXISTS idx_docs_patient_status
    ON public.medical_documents (patient_id, processing_status);

-- Keep clinician-visible identity warnings after a successful extraction commit.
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
        error_message = NULLIF(p_document_update->>'error_message', '')
    WHERE id = p_document_id
    RETURNING to_jsonb(medical_documents.*) INTO updated_doc;

    RETURN jsonb_build_object(
        'document', updated_doc,
        'facts_count', jsonb_array_length(COALESCE(p_facts, '[]'::jsonb)),
        'visits_count', jsonb_array_length(COALESCE(p_visits, '[]'::jsonb))
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.commit_document_extraction(uuid, uuid, jsonb, jsonb, jsonb, jsonb) TO authenticated, service_role;
