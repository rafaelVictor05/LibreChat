import React from 'react';
import type { TSearchSnippetSegment } from 'librechat-data-provider';
import Snippet from './Snippet';
import { cn } from '~/utils';

interface ConvoLinkProps {
  isActiveConvo: boolean;
  isPopoverActive: boolean;
  title: string | null;
  onRename: () => void;
  isSmallScreen: boolean;
  localize: (key: any, options?: any) => string;
  children: React.ReactNode;
  snippet?: TSearchSnippetSegment[];
}

const ConvoLink: React.FC<ConvoLinkProps> = ({
  isActiveConvo,
  isPopoverActive,
  title,
  onRename,
  isSmallScreen,
  localize,
  children,
  snippet,
}) => {
  const hasSnippet = !!snippet?.length;
  return (
    <div
      className={cn(
        'flex grow gap-2 overflow-hidden rounded-lg px-2',
        hasSnippet ? 'items-start py-1' : 'items-center',
        isActiveConvo || isPopoverActive ? 'bg-surface-active-alt' : '',
      )}
      title={title ?? undefined}
      aria-current={isActiveConvo ? 'page' : undefined}
      style={{ width: '100%' }}
    >
      {children}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div
          className="relative flex-1 grow overflow-hidden whitespace-nowrap"
          style={{ textOverflow: 'clip' }}
          onDoubleClick={(e) => {
            if (isSmallScreen) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            onRename();
          }}
          aria-label={title || localize('com_ui_untitled')}
        >
          {title || localize('com_ui_untitled')}
        </div>
        {snippet && snippet.length > 0 && <Snippet segments={snippet} />}
      </div>
      <div
        className={cn(
          'pointer-events-none absolute right-0.5 top-0.5 w-20 rounded-r-md bg-gradient-to-l',
          hasSnippet ? 'h-7' : 'bottom-0.5',
          isActiveConvo || isPopoverActive
            ? 'from-surface-active-alt'
            : 'from-surface-primary-alt from-0% to-transparent group-hover:from-surface-active-alt group-hover:from-40%',
        )}
        aria-hidden="true"
      />
    </div>
  );
};

export default ConvoLink;
