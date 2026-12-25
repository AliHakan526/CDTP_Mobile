import { File, Paths } from "expo-file-system";
import type { Report } from "./engine";
export const movie = (id: number) => new File(Paths.document, id + ".mp4");
export const settings = new File(Paths.document, "calibration.json");
export function save(r: Report) {
  const file = new File(Paths.document, "run-" + r.start + ".json");
  const temp = new File(Paths.document, "run-" + r.start + ".tmp");
  temp.create();
  temp.write(JSON.stringify(r));
  temp.move(file);
}
export function history() {
  return Paths.document
    .list()
    .flatMap((f) => {
      if (f instanceof File && /^run-\d+\.json$/.test(f.name)) {
        try {
          return [JSON.parse(f.textSync()) as Report];
        } catch {
          return [];
        }
      }
      return [];
    })
    .sort((a, b) => b.start - a.start);
}
