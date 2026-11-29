import React from 'react';
import type { TSearchSnippetSegment } from 'librechat-data-provider';

/** Excerpt of the message that matched a search, with the matched term emphasized */
const Snippet: React.FC<{ segments: TSearchSnippetSegment[] }> = ({ segments }) => (
  <div className="line-clamp-2 whitespace-normal break-words text-xs leading-snug text-text-secondary">
    {segments.map((segment, index) =>
      segment.hit ? (
        <mark key={index} className="bg-transparent font-semibold text-text-primary">
          {segment.text}
        </mark>
      ) : (
        <span key={index}>{segment.text}</span>
      ),
    )}
  </div>
);

export default Snippet;
