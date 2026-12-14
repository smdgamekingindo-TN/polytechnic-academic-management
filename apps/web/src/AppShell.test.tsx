import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppShell } from './components/AppShell';

describe('AppShell', () => {
  it('shows planned administration modules for ADMIN and hides them for TEACHER', () => {
    const adminHtml = renderToStaticMarkup(
      <AppShell
        view="home"
        onSelectView={() => undefined}
        userFullName="Admin User"
        userRole="ADMIN"
        busy={false}
        onLogout={() => undefined}
      >
        <div>Body</div>
      </AppShell>,
    );
    const teacherHtml = renderToStaticMarkup(
      <AppShell
        view="attendance"
        onSelectView={() => undefined}
        userFullName="Teacher User"
        userRole="TEACHER"
        busy={false}
        onLogout={() => undefined}
      >
        <div>Body</div>
      </AppShell>,
    );

    expect(adminHtml).toContain('PLANNED MODULES');
    expect(adminHtml).toContain('College setup');
    expect(adminHtml).toContain('AI configuration');
    expect(teacherHtml).not.toContain('PLANNED MODULES');
    expect(teacherHtml).not.toContain('AI configuration');
    expect(teacherHtml).toContain('aria-current="page"');
  });
});
