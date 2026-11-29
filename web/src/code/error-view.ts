// What the error box shows (code spec 9.1, 9.3). Pure, so a vitest can check it: the sentence and
// the line always; the original Python line only when there is one (a LimitError has none).
import { errorLineText } from "./messages";

export interface ErrorView {
  sentence: string;
  where: string;
  whereHidden: boolean;
  original: string;
  originalHidden: boolean;
  retryHidden: boolean;
}

export function errorView(sentence: string, line: number | null, original: string, retry: boolean): ErrorView {
  return {
    sentence,
    where: errorLineText(line),
    whereHidden: line === null,
    original,
    originalHidden: original === "",
    retryHidden: !retry,
  };
}
