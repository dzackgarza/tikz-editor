import "./variables.css";
import { SettingsModal } from "./SettingsModal";
import { useAppliedColorScheme } from "./useAppliedColorScheme";

export function SettingsWindow({ onClose }: { onClose: () => void }) {
  useAppliedColorScheme();
  return <SettingsModal onClose={onClose} />;
}
