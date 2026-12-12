"""Optional AI provider layer (constitution VIII).

Only strings composed by product code reach a provider: aggregates and metadata, never raw source
records, credentials, or users' personal data. The structure generator of 052 sends the scan of a
source — describe output, response shapes and formats — never a row value; the analytics surfaces
send bounded context and a names-only catalogue.

Feature 078: the one provider this module answers is the internal OPP privacy proxy. Every request
declares its sensitive values (`app.ai.privacy`) and leaves through OPP, which masks them before
the upstream sees them and restores them in the answer. There is no direct provider client in the
product path; when OPP is unavailable the call fails closed. Provider keys never leave this
package: errors are redacted before they surface.
"""
from dataclasses import dataclass, field
from typing import Protocol

from app.ai.errors import CODES as ERROR_CODES
from app.ai.errors import MESSAGES as MESSAGES
from app.ai.errors import action_for, transient
from app.config import Settings
from app.i18n import t


class AIError(Exception):
    """A provider failure with a code from `app.ai.errors` and the provider's own words."""

    def __init__(self, code: str, detail: str | None = None,
                 retry_after: float | None = None):
        assert code in ERROR_CODES, code
        super().__init__(code)
        self.code = code
        self.detail = detail            # already redacted; for logs and the admin page
        self.retry_after = retry_after  # seconds the provider asked for, when it said

    @property
    def message(self) -> str:
        return t(f"ai.error.{self.code}")

    @property
    def action(self) -> str | None:
        return action_for(self.code)

    @property
    def transitory(self) -> bool:
        return transient(self.code)



@dataclass(frozen=True)
class AIReply:
    text: str
    model: str
    #: Usage the provider reported, when it did (feature 052 sums it for the run's ceiling). Zero
    #: means "not reported": the caller estimates.
    tokens_in: int = field(default=0, compare=False)
    tokens_out: int = field(default=0, compare=False)


class Provider(Protocol):
    name: str
    model: str

    def complete(self, prompt: str, *, system: str | None = None, max_tokens: int | None = 1024,
                 effort: str | None = None) -> AIReply: ...


def redact(text: str, secret: str | None, limit: int = 200) -> str:
    """Truncate provider messages and remove the key, so they are safe to log or return."""
    if secret:
        text = text.replace(secret, "***")
    return text if len(text) <= limit else text[: limit - 1] + "…"


def get_provider(settings: Settings) -> Provider:
    """The configured provider — always OPP. Raises `not_configured` when AI is off, incomplete or
    the proxy is not configured: an installation without the proxy sends nothing."""
    if not settings.ai_enabled:
        raise AIError("not_configured")
    if settings.ai_provider != "openai_compatible":
        # OPP fronts an OpenAI-compatible chat API. A protocol it cannot proxy (the Anthropic
        # Messages API) is refused here instead of being sent around the proxy.
        raise AIError("provider_error", "opp:unsupported_provider")
    if not settings.opp_base_url:
        raise AIError("not_configured")
    from app.ai.opp import OPPProvider
    return OPPProvider(settings)
