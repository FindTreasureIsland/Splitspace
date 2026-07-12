import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ReadMarkdownDocumentResult } from '../../shared/domain.js';

export class MarkdownDocumentService {
  read(filePath: string): ReadMarkdownDocumentResult {
    return {
      path: filePath,
      title: path.basename(filePath),
      markdown: readFileSync(filePath, 'utf8')
    };
  }
}
