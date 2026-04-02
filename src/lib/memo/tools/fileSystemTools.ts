import { promises as fs } from "node:fs";
import path from "node:path";

function resolveUnderRoot(memoryRoot: string, relativePath: string) {
  const root = path.resolve(memoryRoot);
  const fullPath = path.resolve(root, relativePath);

  if (!fullPath.startsWith(root)) {
    throw new Error(`Invalid memory path: ${relativePath}`);
  }

  return fullPath;
}

async function ensureParentDir(filePath: string) {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
}

export async function createAFile(
  memoryRoot: string,
  relativePath: string,
  content = ""
) {
  const fullPath = resolveUnderRoot(memoryRoot, relativePath);
  await ensureParentDir(fullPath);
  await fs.writeFile(fullPath, content, "utf-8");
  return fullPath;
}

export async function appendAFile(
  memoryRoot: string,
  relativePath: string,
  content: string
) {
  const fullPath = resolveUnderRoot(memoryRoot, relativePath);
  await ensureParentDir(fullPath);
  await fs.appendFile(fullPath, content, "utf-8");
  return fullPath;
}

export async function readFile(memoryRoot: string, relativePath: string) {
  const fullPath = resolveUnderRoot(memoryRoot, relativePath);
  return fs.readFile(fullPath, "utf-8");
}

export async function emptyFile(memoryRoot: string, relativePath: string) {
  const fullPath = resolveUnderRoot(memoryRoot, relativePath);
  await ensureParentDir(fullPath);
  await fs.writeFile(fullPath, "", "utf-8");
  return fullPath;
}
