import { useEffect, useState, type FormEvent } from 'react';
import type { AuthSession, AiConfiguration } from './api';
import { deleteAiConfiguration, getAiConfiguration, saveAiConfiguration, testAiConfiguration } from './api';

type Props = { session: AuthSession };

export function AiSettingsPanel({ session }: Props): React.JSX.Element {
  const [configuration, setConfiguration] = useState<AiConfiguration | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-2.5-flash');
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function reload() {
    const current = await getAiConfiguration(session.accessToken);
    setConfiguration(current);
    setModel(current.model);
    setEnabled(current.enabled);
  }
  useEffect(() => {
    let active = true;
    getAiConfiguration(session.accessToken).then(current => {
      if (!active) return;
      setConfiguration(current); setModel(current.model); setEnabled(current.enabled);
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load AI configuration.'); });
    return () => { active = false; };
  }, [session.accessToken]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const next = await saveAiConfiguration(session.accessToken, { ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), model: model.trim(), enabled });
      setConfiguration(next); setApiKey(''); setNotice('Gemini configuration saved securely on the server.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save Gemini configuration.'); }
    finally { setBusy(false); }
  }
  async function handleTest() {
    setBusy(true); setError(''); setNotice('');
    try { const result = await testAiConfiguration(session.accessToken); setNotice(`Connection successful · ${result.model}`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Gemini connection test failed.'); }
    finally { setBusy(false); }
  }
  async function handleRemove() {
    if (!window.confirm('Remove the saved Gemini API key for this college?')) return;
    setBusy(true); setError(''); setNotice('');
    try { await deleteAiConfiguration(session.accessToken); await reload(); setApiKey(''); setNotice('Gemini configuration removed.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to remove Gemini configuration.'); }
    finally { setBusy(false); }
  }

  return <section className="page-heading">
    <div><p className="eyebrow">ADMINISTRATION</p><h1>AI configuration</h1><p className="intro">Configure the college's server-side Gemini provider. API credentials are never exposed to teachers or sent to the browser after saving.</p></div>
    <div className="ai-settings-card">
      <h2>Google Gemini</h2>
      <p className="muted">Gemini is the first supported AI provider for question-paper assistance. Generation will require an internet connection and teacher review.</p>
      <div className="ai-settings-status"><span aria-hidden="true">{configuration?.configured ? '●' : '○'}</span><strong>{configuration?.configured ? (configuration.enabled ? 'Configured · Enabled' : 'Configured · Disabled') : 'Not configured'}</strong></div>
      <form className="ai-settings-form" onSubmit={handleSave}>
        <label>Gemini API key
          <input type="password" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder={configuration?.configured ? 'Saved key is hidden — enter only to replace it' : 'Paste your Gemini API key'} autoComplete="new-password" />
        </label>
        <p className="ai-settings-help">{configuration?.configured ? 'Leave blank to keep the existing key. The saved key is encrypted on the API server.' : 'The key is encrypted with AES-256-GCM before it is stored. It is never returned by the API.'}</p>
        <label>Gemini model
          <input value={model} onChange={event => setModel(event.target.value)} placeholder="gemini-2.5-flash" required maxLength={80} />
        </label>
        <label className="ai-settings-toggle"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Enable Gemini for this college</label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="attendance-notice" role="status">{notice}</p>}
        <div className="ai-settings-actions">
          <button className="primary-button" type="submit" disabled={busy || !model.trim()}>{busy ? 'Working…' : 'Save configuration'}</button>
          <button className="secondary-button" type="button" onClick={handleTest} disabled={busy || !configuration?.configured || !configuration.enabled}>Test connection</button>
          {configuration?.configured && <button className="secondary-button" type="button" onClick={handleRemove} disabled={busy}>Remove key</button>}
        </div>
      </form>
      <p className="ai-settings-help">Only the college Admin can manage this setting. HOD and Teacher accounts cannot view or modify provider credentials. Question-paper generation is online-only; generated content must be reviewed by a teacher. Answer keys are not generated.</p>
    </div>
  </section>;
}
