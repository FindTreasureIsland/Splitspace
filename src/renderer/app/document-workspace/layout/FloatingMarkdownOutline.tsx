import { X } from 'lucide-react';
import type { DocumentOutlineItem } from '../types';

export function FloatingMarkdownOutline({ outline, onClose }: { outline: DocumentOutlineItem[]; onClose: () => void }) {
  return (
    <aside className="markdown-outline-floating" aria-label="Markdown 浮动大纲">
      <div className="markdown-outline-floating-head">
        <strong>大纲</strong>
        <button type="button" onClick={onClose} aria-label="关闭大纲">
          <X size={12} />
        </button>
      </div>
      <div className="markdown-outline-floating-list">
        {outline.length > 0 ? (
          outline.map((item) => (
            <a key={`${item.line}-${item.text}`} style={{ paddingLeft: `${Math.max(0, item.level - 1) * 10}px` }} href={`#md-line-${item.line}`}>
              {item.text}
            </a>
          ))
        ) : (
          <span>暂无标题</span>
        )}
      </div>
    </aside>
  );
}
