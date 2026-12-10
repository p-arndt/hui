// The icon per file kind, shared by the tree and the preview.
import Folder from "@lucide/svelte/icons/folder";
import File from "@lucide/svelte/icons/file";
import FileCode from "@lucide/svelte/icons/file-code";
import FileText from "@lucide/svelte/icons/file-text";
import FileArchive from "@lucide/svelte/icons/file-archive";
import FileImage from "@lucide/svelte/icons/file-image";
import { fileKind, type FileKind } from "./format";

export type Icon = typeof File;

const ICONS: Record<FileKind, Icon> = {
  dir: Folder,
  code: FileCode,
  text: FileText,
  archive: FileArchive,
  image: FileImage,
  file: File,
};

export function fileIcon(name: string): Icon {
  return ICONS[fileKind(name, false)];
}

