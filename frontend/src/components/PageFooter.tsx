// src/components/PageFooter.tsx
import { Caption } from '@/components/ui/typography';
import { BUILD, buildLabel, builtText } from '@/lib/buildInfo';
import { SUPPORT_EMAIL } from '@/lib/support';

interface PageFooterProps {
  /** Page-specific context shown between the company name and the Support link.
   *  Defaults to "Internal Portal". */
  context?: string;
}

export default function PageFooter({ context = 'Internal Portal' }: PageFooterProps) {
  return (
    <footer className="bg-surface border-t border-outline mt-auto w-full px-md lg:px-lg">
      <div className="max-w-7xl mx-auto py-md md:py-lg">
        <Caption className="text-text-weak text-xs md:text-sm">
          © {new Date().getFullYear()} Scanfil APAC • {context} •{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-primary hover:text-primary-700 underline ml-sm transition-colors duration-normal"
          >
            Support
          </a>
          {/* Which build this page is, so a screenshot or a call to support says what it was seen on. */}
          {' • '}
          <span title={builtText(BUILD) || undefined}>{buildLabel(BUILD)}</span>
        </Caption>
      </div>
    </footer>
  );
}
