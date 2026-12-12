import fs from 'fs';
import path from 'path';

function stripSurroundingQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function resolveDefaultEnvPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../.env'),
    path.resolve(process.cwd(), '.env')
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

export function loadEnv(envFilePath?: string): void {
  const targetPath = envFilePath ?? resolveDefaultEnvPath();
  if (!targetPath || !fs.existsSync(targetPath)) {
    return;
  }

  const content = fs.readFileSync(targetPath, 'utf-8');
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    if (key === '' || process.env[key] !== undefined) {
      continue;
    }

    const rawValue = trimmed.slice(eqIndex + 1).trim();
    process.env[key] = stripSurroundingQuotes(rawValue);
  }
}
