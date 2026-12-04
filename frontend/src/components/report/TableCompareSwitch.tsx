import type { ReportComparison } from "../../api/types";
import { useT } from "../../i18n";
import { Switch } from "../Switch";

/** Feature 072: the table header's «Comparar con período anterior / año anterior» switch. */
export function TableCompareSwitch({
  comparison,
  checked,
  onChange,
}: {
  comparison: ReportComparison | undefined;
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const t = useT();
  if (!comparison) return null;
  const word = t.reportParams.compareLabels[comparison.mode] ?? comparison.mode;
  const label = t.reportParams.dataTable.compareSwitch(word);
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-subtle px-3 py-1.5 text-sm text-ink-2"
         data-table-compare-switch="">
      <span className="min-w-0">{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}
