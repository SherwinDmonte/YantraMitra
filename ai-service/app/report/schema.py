"""The schema the language model fills in (Gemini JSON-schema structured output).

Only the parts the model should write are here. Machine details, reported symptoms,
the numbered sources, confidence and evidence-quality scores are added afterwards by
our own code, so the model can never alter or invent them.
"""

from typing import Literal

from pydantic import BaseModel, Field

EvidenceLabel = Literal["confirmed", "inferred", "requires_verification"]
Likelihood = Literal["high", "medium", "low"]


class LlmFinding(BaseModel):
    text: str = Field(description="One concise statement (a cause, a check, or an action).")
    details: str | None = Field(
        default=None, description="Optional specifics: values, locations, how to check."
    )
    evidence_type: EvidenceLabel = Field(
        description=(
            "confirmed = explicitly stated in a cited source; inferred = reasoned from cited "
            "sources; requires_verification = not in the sources (general knowledge) - the "
            "technician must verify it."
        )
    )
    likelihood: Likelihood | None = Field(
        default=None, description="Possible causes only: how likely this cause is."
    )
    citations: list[str] = Field(
        default_factory=list, description="Source ids supporting this item, e.g. ['S1', 'S3']."
    )


class LlmEvidence(BaseModel):
    source_id: str = Field(description="Id of the source the excerpt is copied from, e.g. 'S2'.")
    excerpt: str = Field(description="Short verbatim quote (max ~300 characters) from that source.")


class LlmReport(BaseModel):
    problem_summary: str = Field(description="2-4 sentences: what is wrong and the main findings.")
    error_code_analysis: str | None = Field(
        default=None,
        description=(
            "Meaning of the error/alarm code according to the sources (cite them), or a clear "
            "statement that the sources do not document it. Null if no code was reported."
        ),
    )
    possible_causes: list[LlmFinding] = Field(description="Most likely first.")
    supporting_evidence: list[LlmEvidence] = Field(
        description="Verbatim excerpts backing the key claims."
    )
    diagnostic_steps: list[LlmFinding] = Field(
        description="Ordered checks, least invasive first; each safe to perform."
    )
    corrective_actions: list[LlmFinding] = Field(
        description="Fixes, each linked to the cause it addresses."
    )
    safety_precautions: list[str] = Field(
        description="Specific precautions for this machine and these steps (cite sources inline)."
    )
    confidence_rationale: str = Field(
        description="Why the diagnosis is or is not reliable, based on the evidence."
    )
    insufficient_evidence: bool = Field(
        description="True if the sources do not support a machine-specific diagnosis."
    )
