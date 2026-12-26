"""Body-part mapping, document chips, nerve conditions, and laterality."""

from app.services.body_part_mapping import (
    apply_laterality_to_name,
    derive_document_body_parts,
    extract_laterality,
    infer_body_parts_from_text,
    resolve_fact_body_parts,
)
from app.services.normalizer import organs_for_canonical_disease
from app.services.pdf_pipeline import ExtractedFact


def test_routine_does_not_match_uti_for_epilepsy_eeg():
    parts = resolve_fact_body_parts(
        {
            "category": "lab",
            "name": "EEG",
            "value": "Intermittent focal epileptiform discharges",
            "source_text": "EEG (routine wake/sleep): Intermittent focal epileptiform discharges",
        }
    )
    assert parts == ["brain"]
    assert "kidneys" not in parts
    assert "bones" not in parts
    assert "kidneys" not in infer_body_parts_from_text("EEG routine wake/sleep")
    assert "bones" not in infer_body_parts_from_text("epileptiform discharges")


def test_vascular_loop_mri_maps_to_brain_not_heart():
    parts = resolve_fact_body_parts(
        {
            "category": "observation",
            "name": "MRI brain (FIESTA)",
            "value": "Mild vascular loop near CN V root",
            "source_text": "MRI brain (FIESTA): Mild vascular loop near CN V root",
            "affected_body_parts": ["brain", "heart"],
        }
    )
    assert parts == ["brain"]
    assert "heart" not in infer_body_parts_from_text("Mild vascular loop near CN V root")


def test_levothyroxine_empty_stomach_maps_to_thyroid_not_stomach():
    parts = resolve_fact_body_parts(
        {
            "category": "medication",
            "name": "Levothyroxine",
            "normalized_name": "levothyroxine",
            "source_text": "Levothyroxine 25 mcg, Once daily empty stomach, 30 days",
            "affected_body_parts": ["thyroid", "stomach"],
        }
    )
    assert parts == ["thyroid"]
    assert "stomach" not in infer_body_parts_from_text("Once daily empty stomach")


def test_document_chips_ignore_unrelated_normal_labs_and_followups():
    migraine_facts = [
        {"category": "diagnosis", "name": "Migraine", "source_text": "Diagnosis: Migraine", "affected_body_parts": ["brain"]},
        {"category": "observation", "name": "Blood pressure", "source_text": "Blood pressure: 116/76 mmHg", "affected_body_parts": ["heart"]},
    ]
    assert derive_document_body_parts(migraine_facts) == ["brain"]

    bells_facts = [
        {"category": "diagnosis", "name": "Bell's palsy", "source_text": "Diagnosis: Bell's palsy", "affected_body_parts": ["brain"]},
        {"category": "lab", "name": "Fasting Glucose", "source_text": "Fasting glucose: 94 mg/dL", "affected_body_parts": ["pancreas"]},
    ]
    assert derive_document_body_parts(bells_facts) == ["brain"]

    neuropathy_facts = [
        {
            "category": "diagnosis",
            "name": "Peripheral neuropathy",
            "source_text": "Diagnosis: Peripheral neuropathy",
            "affected_body_parts": ["brain"],
        },
        {"category": "lab", "name": "Fasting Glucose", "value": "112", "affected_body_parts": ["pancreas"]},
    ]
    assert derive_document_body_parts(neuropathy_facts) == ["brain"]

    trigeminal_facts = [
        {
            "category": "diagnosis",
            "name": "Trigeminal neuralgia",
            "source_text": "Diagnosis: Trigeminal neuralgia",
            "affected_body_parts": ["brain"],
        },
        {
            "category": "followup",
            "name": "Review in 3 weeks",
            "source_text": "check sodium/liver tests after starting therapy; review in 3 weeks.",
            "affected_body_parts": ["liver"],
        },
    ]
    assert derive_document_body_parts(trigeminal_facts) == ["brain"]

    arrhythmia_facts = [
        {"category": "diagnosis", "name": "Arrhythmia", "source_text": "Diagnosis: Arrhythmia", "affected_body_parts": ["heart"]},
        {"category": "lab", "name": "TSH", "value": "1.8", "affected_body_parts": ["thyroid"]},
    ]
    assert derive_document_body_parts(arrhythmia_facts) == ["heart"]


def test_nerve_conditions_map_to_brain_nerves_not_bones_or_unmapped():
    assert resolve_fact_body_parts({"category": "diagnosis", "name": "Sciatica", "source_text": "Diagnosis: Sciatica"}) == ["brain"]
    assert resolve_fact_body_parts(
        {"category": "diagnosis", "name": "Peripheral neuropathy", "source_text": "Diagnosis: Peripheral neuropathy"}
    ) == ["brain"]
    assert resolve_fact_body_parts({"category": "diagnosis", "name": "Bell's palsy", "source_text": "Diagnosis: Bell's palsy"}) == [
        "brain"
    ]
    assert resolve_fact_body_parts(
        {"category": "diagnosis", "name": "Trigeminal neuralgia", "source_text": "Diagnosis: Trigeminal neuralgia"}
    ) == ["brain"]
    assert resolve_fact_body_parts(
        {
            "category": "observation",
            "name": "Axillary nerve check",
            "source_text": "Axillary nerve check: Regimental badge sensation intact",
            "affected_body_parts": ["brain"],
        }
    ) == ["brain"]


def test_vitamin_b12_deficiency_maps_to_nerves():
    assert organs_for_canonical_disease("Vitamin B12 deficiency") == ["brain"]
    assert resolve_fact_body_parts(
        {"category": "diagnosis", "name": "Vitamin B12 deficiency", "source_text": "Diagnosis: Vitamin B12 deficiency"}
    ) == ["brain"]
    assert derive_document_body_parts(
        [{"category": "diagnosis", "name": "Vitamin B12 deficiency", "affected_body_parts": []}]
    ) == ["brain"]
    assert resolve_fact_body_parts(
        {"category": "lab", "name": "Serum Vitamin B12", "value": "168", "source_text": "Serum Vitamin B12: 168 pg/mL"}
    ) == ["brain"]
    assert resolve_fact_body_parts(
        {"category": "medication", "name": "Cyanocobalamin", "normalized_name": "cyanocobalamin"}
    ) == ["brain"]


def test_laterality_carried_from_page_reason_for_visit():
    shoulder_page = (
        "Diagnosis: Shoulder dislocation\n"
        "Reason for visit: Sudden right shoulder deformity and severe pain after a fall during badminton."
    )
    assert extract_laterality("Diagnosis: Shoulder dislocation", page_text=shoulder_page) == "right"
    assert apply_laterality_to_name("Shoulder dislocation", "right") == "Right Shoulder dislocation"

    sciatica_page = "Reason for visit: Sharp radiating pain from lower back down the posterior right leg while walking."
    assert extract_laterality("Diagnosis: Sciatica", page_text=sciatica_page) == "right"

    bells_page = "Reason for visit: Right-sided facial droop noticed on waking along with altered taste sensation."
    assert extract_laterality("Diagnosis: Bell's palsy", page_text=bells_page) == "right"

    trigeminal_page = "Reason for visit: Brief electric-shock pain in the right cheek triggered by brushing teeth or chewing."
    assert extract_laterality("Diagnosis: Trigeminal neuralgia", page_text=trigeminal_page) == "right"

    left_hand = "Reason for visit: Swelling and difficulty making a fist after accidental blunt trauma to the left hand."
    assert extract_laterality("Diagnosis: Hand fracture", page_text=left_hand) == "left"

    right_hand = "Reason for visit: Pain, swelling, and tenderness over the right 5th metacarpal after a fall on an outstretched hand."
    assert extract_laterality("Diagnosis: Hand fracture", page_text=right_hand) == "right"

    left_wrist = "Reason for visit: Persistent aching and stiffness around the left wrist after a direct landing injury."
    assert extract_laterality("Diagnosis: Wrist fracture", page_text=left_wrist) == "left"

    left_knee = "Reason for visit: Audible pop and acute left knee pain after sudden pivoting while running."
    assert extract_laterality("Diagnosis: Knee ligament injury", page_text=left_knee) == "left"

    right_arm = "Reason for visit: Severe right mid-arm pain and reduced elevation after an accidental fall."
    assert extract_laterality("Diagnosis: Arm fracture", page_text=right_arm) == "right"

    both_feet = "Reason for visit: Gradual tingling and pins-and-needles numbness in both feet over 3 months."
    assert extract_laterality("Diagnosis: Peripheral neuropathy", page_text=both_feet) == "bilateral"


def test_upload_reported_body_areas_still_contribute_document_chips():
    facts = [
        {
            "category": "condition",
            "name": "left leg knee injury",
            "source_text": "Reported on upload: left leg knee injury [Skeleton & Joints]",
            "affected_body_parts": ["bones"],
        }
    ]
    assert derive_document_body_parts(facts, upload_parts=["bones"]) == ["bones"]


def test_page_context_does_not_retag_unrelated_labs():
    migraine_page = "Diagnosis: Migraine\nBlood pressure: 116/76 mmHg\nMRI brain (plain): No structural abnormality"
    parts = resolve_fact_body_parts(
        {
            "category": "observation",
            "name": "Blood pressure",
            "value": "116/76",
            "source_text": "Blood pressure: 116/76 mmHg",
        },
        page_text=migraine_page,
    )
    assert parts == ["heart"]
    glucose = resolve_fact_body_parts(
        {
            "category": "lab",
            "name": "Fasting Glucose",
            "value": "94",
            "source_text": "Fasting glucose: 94 mg/dL",
        },
        page_text="Diagnosis: Bell's palsy\nFasting glucose: 94 mg/dL",
    )
    assert glucose == ["pancreas"]
    calcium = resolve_fact_body_parts(
        {
            "category": "lab",
            "name": "Serum calcium",
            "value": "9.4",
            "source_text": "Serum calcium: 9.4 mg/dL",
        },
        page_text="Diagnosis: Hand fracture\nSerum calcium: 9.4 mg/dL",
    )
    assert "bones" not in calcium


def test_extracted_fact_schema_still_accepts_body_parts():
    fact = ExtractedFact(
        category="diagnosis",
        name="Migraine",
        source_page=1,
        source_text="Diagnosis: Migraine",
        affected_body_parts=["brain"],
    )
    assert fact.affected_body_parts == ["brain"]
