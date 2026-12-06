import type { AnalyticsChoice } from "../../analytics/types";
import { useT } from "../../i18n";
import { Button } from "../Button";

export function ClarifyChoices({ choices, onChoose }:
  { choices: AnalyticsChoice[]; onChoose: (choice: AnalyticsChoice) => void }) {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t.analytics.clarification}
      data-testid="analytics-clarify">
      {choices.map((choice) => (
        <Button key={choice.id} variant="secondary" onClick={() => onChoose(choice)}>
          {choice.label}
        </Button>
      ))}
    </div>
  );
}
