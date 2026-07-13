import { Copy, Edit3, Eye, ListPlus, ListTree } from 'lucide-react';
import type { DocumentMode } from '../types';

type DocumentFooterProps = {
  lines: number;
  characters: number;
  annotationCount: number;
  mode: DocumentMode;
  showOutline: boolean;
  onCopy: () => void;
  onAddToContext?: () => void;
  onToggleMode: () => void;
  onToggleOutline: () => void;
};

export function DocumentFooter({ lines, characters, annotationCount, mode, showOutline, onCopy, onAddToContext, onToggleMode, onToggleOutline }: DocumentFooterProps) {
  return (
    <footer className="markdown-window-footer">
      <div className="markdown-footer-stats">
        <span>行数 {lines}</span>
        <span>字数 {characters}</span>
        <span>批注 {annotationCount}</span>
      </div>
      <div className="markdown-footer-actions">
        <button type="button" onClick={onCopy} aria-label="复制 Markdown 内容" title="复制 Markdown 内容">
          <Copy size={14} />
        </button>
        {onAddToContext && (
          <button type="button" onClick={onAddToContext} aria-label="加入当前任务 Context" title="加入当前任务 Context">
            <ListPlus size={14} />
          </button>
        )}
        <button type="button" onClick={onToggleMode} aria-label="切换编辑预览" title="切换编辑预览">
          {mode === 'preview' ? <Edit3 size={14} /> : <Eye size={14} />}
        </button>
        <button
          type="button"
          className={showOutline ? 'active' : ''}
          onClick={onToggleOutline}
          aria-label="显示或隐藏大纲"
          title="显示或隐藏大纲"
        >
          <ListTree size={14} />
        </button>
      </div>
    </footer>
  );
}
