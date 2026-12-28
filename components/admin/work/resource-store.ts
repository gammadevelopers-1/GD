import { startCompanyUpload } from "@/app/(admin)/company/actions";
import {
  addPortfolioFiles,
  removePortfolioFile,
} from "@/app/(admin)/portfolio/actions";
import {
  addWorkFiles,
  removeWorkFile,
  startWorkFileUpload,
} from "@/app/(admin)/tasks/actions";
import type { ChatFile } from "@/lib/chat/messages";
import type { ResourceHome } from "@/lib/work/resources";

type Upload = { name: string; size: number };

// Where the files of a Resources box are kept.
export const resourceStore = (home: ResourceHome) =>
  home.kind === "portfolio"
    ? {
        start: (file: Upload) => startCompanyUpload("portfolio", file),
        add: (files: ChatFile[]) => addPortfolioFiles(home.id, files),
        remove: (id: string) => removePortfolioFile(home.id, id),
      }
    : {
        start: (file: Upload) => startWorkFileUpload(home, file),
        add: (files: ChatFile[]) => addWorkFiles(home, files),
        remove: (id: string) => removeWorkFile(home, id),
      };
