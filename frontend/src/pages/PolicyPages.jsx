import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Brand } from "../components/Brand";
import { PolicyLinks } from "../components/PolicyLinks";
import { PRIVACY_CONTACT } from "../lib/privacyContact";

const VERSION = "1.1.0";
const Contact = () => <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>;

function PolicyDocument({ title, intro, sections }) {
  const { hash } = useLocation();
  useEffect(() => {
    document.getElementById(hash.slice(1) || "top")?.scrollIntoView?.();
  }, [hash, title]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | NexusAI`;
    return () => { document.title = previousTitle; };
  }, [title]);

  return (
    <div className="auth-shell" id="top">
      <header className="auth-masthead flex-wrap gap-x-5 gap-y-3 py-4">
        <Link to="/" aria-label="NexusAI home"><Brand /></Link>
        <PolicyLinks />
      </header>

      <main className="mx-auto w-full max-w-5xl py-8 sm:py-12">
        <div className="mb-8 border-b border-[var(--border-color)] pb-6">
          <h1 className="display-heading">{title}</h1>
          <p className="mt-3 text-xs text-[var(--text-secondary)]">Version {VERSION}</p>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">{intro}</p>
        </div>
        <div className="grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12">
          <nav aria-label="Table of contents" className="self-start rounded-lg border border-[var(--border-color)] bg-[var(--field)] p-4 lg:sticky lg:top-5 lg:max-h-[calc(100dvh-2.5rem)] lg:overflow-y-auto">
            <h2 className="mb-2 text-sm font-semibold">On this page</h2>
            <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-1">
              {sections.map(({ id, heading }) => (
                <li key={id}><a className="block py-1 text-[var(--accent)] hover:underline" href={`#${id}`}>{heading}</a></li>
              ))}
            </ul>
          </nav>

          <article className="min-w-0 space-y-7 text-[15px] leading-7 [overflow-wrap:anywhere] [&_a]:text-[var(--accent)] [&_a]:underline [&_a]:underline-offset-4 [&_li]:my-1 [&_ul]:list-disc [&_ul]:pl-5">
            {sections.map(({ id, heading, content }) => (
              <section key={id} className="settings-section space-y-3" aria-labelledby={id}>
                <h2 id={id} className="scroll-mt-6" tabIndex={-1}>{heading}</h2>
                {content}
              </section>
            ))}
            <footer className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <a href="#top">Back to top</a>
              <Link to="/settings#privacy">Privacy settings</Link>
            </footer>
          </article>
        </div>
      </main>
    </div>
  );
}

const privacySections = [
  {
    id: "operator", heading: "Who operates NexusAI", content: (
      <p>NexusAI is an independent AI application in beta operated by Aditya Agarwal. Its primary jurisdiction is India. This policy explains how NexusAI handles information when you visit the application, create an account, or use its features. For privacy requests or grievances, email <Contact />.</p>
    ),
  },
  {
    id: "account-and-google", heading: "Account information and Google sign-in", content: (
      <>
        <p>NexusAI uses your name and email to identify your account. If you provide an age, NexusAI stores it for eligibility checks. It also records your sign-in method, account creation date, and email verification status. If you set a NexusAI password, including on a linked account, NexusAI uses the password to authenticate you and stores a bcrypt hash.</p>
        <p>When you use Google sign-in, NexusAI verifies the Google identity token. It uses your Google account identifier, email address, and verified-email status to identify your account. For a new Google account, it also uses the name supplied by Google as the initial display name. Connecting Google to an existing password account requires your current NexusAI password and a verified Google account with the same email address. Adding a NexusAI password to a Google account requires Google verification. NexusAI uses short-lived verification challenges for these changes.</p>
        <p>Google identity information is used for account management and sign-in. NexusAI does not request access to Gmail messages, Google Drive files, contacts, photos, calendars, or your Google password. Its sign-in integration may connect your browser to Google. See the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a> and <a href="https://developers.google.com/identity/protocols/oauth2/policies">Google OAuth policies</a>.</p>
      </>
    ),
  },
  {
    id: "conversations", heading: "Conversations, comparisons, and usage", content: (
      <>
        <p>NexusAI stores your prompts, generated replies, chat history, and conversation summaries. It uses recent messages and summaries to provide context for later replies. It stores comparison prompts, model responses, and any comparison preference you submit. It may also keep the titles and links of web search sources attached to a response.</p>
        <p>NexusAI records model and token usage to enforce quotas, and tracks search usage to apply search limits. Response timing and status help run and troubleshoot the service. Chat requests can include your browser time zone to support time-related answers.</p>
      </>
    ),
  },
  {
    id: "cookies-and-browser", heading: "Cookies, browser storage, and operational data", content: (
      <>
        <p>A signed session token in an HTTP-only cookie keeps you signed in. The session normally lasts one hour. Browser storage keeps preferences such as theme and selected model, as well as account-specific search mode and any approximate location you save. These browser settings work alongside server-side permissions. Clearing the browser’s storage does not change those permissions.</p>
        <p>NexusAI uses network information such as IP addresses for request limits and uses operational diagnostics such as request failures, model timing, and usage to troubleshoot the service. Your browser may load sign-in resources and fonts from Google. When you open a search source, the destination site handles that visit under its own policies.</p>
      </>
    ),
  },
  {
    id: "providers", heading: "Services that process information", content: (
      <>
        <ul>
          <li><strong>Google</strong> provides sign-in and identity verification. Google also serves the fonts used by the interface.</li>
          <li><strong>OpenRouter and underlying AI providers</strong> process prompts and relevant context to generate replies, compare models, summarize chats, and, when needed, classify or prepare a search query.</li>
          <li><strong>Tavily</strong> processes eligible search queries when web search is enabled. <strong>Ola Maps</strong> processes coordinates when you choose device-based location detection.</li>
          <li><strong>MongoDB Atlas</strong> hosts application records. <strong>Render</strong> runs the backend API. <strong>Vercel</strong> serves the frontend and forwards API requests to the backend.</li>
        </ul>
        <p>These services process information to support the features described here. NexusAI may also disclose information where required by applicable law or a valid authority request.</p>
      </>
    ),
  },
  {
    id: "ai-routing", heading: "AI privacy and provider routing", content: (
      <>
        <p>By default, NexusAI sends OpenRouter the routing instruction <code>data_collection: "deny"</code> to exclude providers that collect user data under OpenRouter’s data policy. This setting does not guarantee zero data retention. OpenRouter applies its own privacy policy, and its account-level privacy settings may further restrict routing.</p>
        <p>If you explicitly allow broader provider routing, NexusAI can send <code>data_collection: "allow"</code>. Additional providers may retain or use prompts, conversation context, and responses under their policies, potentially for model training. Faster responses are not guaranteed. You can withdraw this permission without losing core AI access. See the <a href="https://openrouter.ai/privacy">OpenRouter Privacy Policy</a> and its <a href="https://openrouter.ai/docs/guides/routing/provider-selection#requiring-providers-to-comply-with-data-policies">provider data policy documentation</a>.</p>
      </>
    ),
  },
  {
    id: "search-and-location", heading: "Optional web search and location", content: (
      <>
        <p>Web search and location awareness are independent and start off. With web search enabled, NexusAI sends eligible search queries to Tavily. NexusAI may use the prompt and recent conversation context to decide whether to search or to turn a follow-up question into a standalone search query. If location is also enabled, a relevant search query may include your saved city or country.</p>
        <p>With location awareness enabled, you can enter a city and country or choose device-based detection. If you choose detection, your browser sends latitude and longitude to NexusAI, which forwards the coordinates to Ola Maps to identify an approximate location. NexusAI saves the selected city and country in your browser and supplies them as context to AI providers on chat requests while that location setting is enabled. The location feature excludes device coordinates from AI requests. Prior replies or summaries may still contain location information discussed earlier.</p>
      </>
    ),
  },
  {
    id: "consent", heading: "Consent, withdrawal, and updates", content: (
      <>
        <p>NexusAI records the purposes you accept, applicable policy and consent versions, acceptance timestamps, age confirmation, and withdrawal events. Core consent enables account-backed AI and conversation features. Web search, location awareness, and broader AI provider routing each require a separate choice.</p>
        <p>Manage permissions in <Link to="/settings#privacy">Settings → Privacy and data management</Link>. Withdrawal affects new processing under that permission. Requests already sent may continue, and withdrawal cannot recall information already shared with a provider. Core withdrawal disables the AI workspace while leaving data management available. Withdrawal and account deletion are separate actions.</p>
        <p>NexusAI posts updated versions here. When a material change requires renewed consent, NexusAI presents the update and requires acceptance before the affected features resume. This version requires existing accounts to review the updated policies. Optional permissions remain off until you explicitly grant them against the applicable disclosure.</p>
      </>
    ),
  },
  {
    id: "retention-and-deletion", heading: "Storage, retention, and deletion", content: (
      <>
        <p>NexusAI generally retains active account records, including consent history and saved conversations, until you delete the relevant item or account, subject to applicable legal and operational requirements. Sign-in challenges expire automatically. Personal daily search counters and shared monthly search counters are configured to expire after their respective UTC periods.</p>
        <p>Account deletion requires a recent sign-in and explicit confirmation. A completed deletion removes your account, consent records, chats and summaries, messages, comparisons, authentication challenges, and account-specific search counters from NexusAI’s active records. It also clears your session and account-specific search and location settings in the browser used to delete the account. Backups, applicable legal or operational records, and copies already held by providers may follow separate retention and deletion schedules. Account deletion does not immediately erase those copies.</p>
      </>
    ),
  },
  {
    id: "choices-and-rights", heading: "Access, correction, and grievances", content: (
      <>
        <ul>
          <li><strong>Access and JSON export.</strong> Review your account and download eligible account data in Settings. The export excludes security secrets and is subject to size and rate limits. Contact the privacy address if the in-app export does not meet your request.</li>
          <li><strong>Correction.</strong> Edit your display name in Settings. For requests involving other account information, email the privacy contact.</li>
          <li><strong>Withdrawal and erasure.</strong> Change individual permissions, withdraw core consent, or request account deletion in Settings. You can also contact NexusAI in writing about your consent or data.</li>
          <li><strong>Grievances.</strong> Contact Aditya Agarwal at <Contact />. Include your account email and describe your request. Keep passwords and sign-in codes out of the message. Identity verification may be needed before account information can be disclosed or changed.</li>
        </ul>
        <p>Where Rule 5(9) of the 2011 SPDI Rules applies, it calls for redress within one month of receipt. The DPDP grievance provisions follow their own commencement schedule. The account controls described here are available during the beta.</p>
      </>
    ),
  },
  {
    id: "international-processing", heading: "International processing", content: (
      <p>NexusAI’s primary jurisdiction is India. Its infrastructure and service providers may process information outside India, depending on the services, configuration, and routing used. Applicable Indian requirements govern any such transfers.</p>
    ),
  },
  {
    id: "security-and-age", heading: "Security and the 18+ beta", content: (
      <>
        <p>NexusAI uses bcrypt password hashing, signed sessions, verified Google identity tokens, short-lived account-linking challenges, request limits, and account-specific access checks. It also checks the origin and format of requests that change account data. These measures reduce risk. No online service can guarantee absolute security.</p>
        <p>The beta is for people aged 18 or older. Eligibility is based on your declaration and any age already recorded on your account. It is not an independently verified age check. If you believe someone under 18 has provided personal information to NexusAI, contact <Contact />.</p>
      </>
    ),
  },
  {
    id: "indian-privacy-framework", heading: "Indian privacy framework", content: (
      <>
        <p>The applicable framework includes the Information Technology Act, 2000, the Sensitive Personal Data or Information Rules, 2011 where applicable, and relevant CERT-In directions. India’s Digital Personal Data Protection Act, 2023 and Digital Personal Data Protection Rules, 2025 come into force in phases. Rights and obligations under that framework apply according to the government’s commencement schedule.</p>
        <p>Official references include the <a href="https://www.indiacode.nic.in/indiacode/handle/123456789/1999?locale=en">Information Technology Act</a>, the <a href="https://dispur.nic.in/itact/it-procedures-sensitive-personal-data-rules-2011.pdf">2011 SPDI Rules</a>, the <a href="https://www.indiacode.nic.in/indiacode/handle/123456789/22037?view_type=browse">DPDP Act</a>, the <a href="https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa">DPDP Rules and commencement notices</a>, and the <a href="https://www.cert-in.org.in/Directions70B.jsp">CERT-In directions under section 70B</a>.</p>
      </>
    ),
  },
];

const termsSections = [
  {
    id: "acceptance", heading: "Acceptance and eligibility", content: (
      <p>These Terms govern use of NexusAI, an independent AI beta operated by Aditya Agarwal. You must be at least 18 years old to use the beta and confirm that you meet that requirement. You accept these Terms on the consent screen before using the AI workspace. If you do not accept, you can decline and sign out or use the available account data controls.</p>
    ),
  },
  {
    id: "availability", heading: "Beta availability and quotas", content: (
      <p>NexusAI relies on OpenRouter’s free models. The model that answers, free model availability, and quota limits can vary. Token quotas and search limits apply, and a request may stop, fail, or be delayed when limits are reached or a provider is unavailable. Beta features may change or be discontinued. Uninterrupted access and any particular response speed are not guaranteed.</p>
    ),
  },
  {
    id: "account-security", heading: "Your account", content: (
      <p>Provide accurate account information and protect your password, Google account, and devices with an active session. Keep login codes and credentials private. If you suspect unauthorized access, contact <Contact />.</p>
    ),
  },
  {
    id: "acceptable-use", heading: "Acceptable use", content: (
      <>
        <p>Use NexusAI lawfully and respect the rights and privacy of others. You must not:</p>
        <ul>
          <li>Use the service for fraud, harassment, impersonation, unlawful surveillance, or other illegal activity.</li>
          <li>Submit material that you lack permission to share or use the service to infringe someone else’s rights.</li>
          <li>Attempt unauthorized access to accounts or systems, distribute malware, disrupt the service, or bypass its security, consent, or quota controls.</li>
        </ul>
      </>
    ),
  },
  {
    id: "ai-output", heading: "AI output and third-party services", content: (
      <p>AI responses may be inaccurate, incomplete, outdated, or misleading. Check important claims, sources, and code before using them. Seek qualified advice for important legal, medical, financial, or similar decisions. NexusAI depends on third parties for sign-in, AI, search, location detection, database services, and hosting. Their availability, limits, and policies can affect how the beta works.</p>
    ),
  },
  {
    id: "your-content", heading: "Your content and processing permissions", content: (
      <p>You retain whatever rights you have in the material you submit. By submitting it, you give NexusAI permission to store and process it and to share it with the relevant service providers as needed to deliver the features you use, subject to the <Link to="/privacy">Privacy Policy</Link> and your consent choices. This includes generating replies, keeping conversation context, and running comparisons you request. Share only material you have the right to submit.</p>
    ),
  },
  {
    id: "privacy-choices", heading: "Privacy and consent choices", content: (
      <p>The <Link to="/privacy">Privacy Policy</Link> explains how NexusAI handles data. Core processing is required to use the AI workspace. Web search, location awareness, and broader AI provider routing are optional. You can change your choices in <Link to="/settings#privacy">Settings</Link>. NexusAI will request renewed acceptance when applicable policy or consent versions change.</p>
    ),
  },
  {
    id: "suspension-and-deletion", heading: "Suspension, termination, and deletion", content: (
      <>
        <p>The operator may restrict, suspend, or end access if an account violates these Terms, creates a material security risk, or must be restricted by law. You can contact the operator about an access decision. You may stop using the beta at any time.</p>
        <p>You can request permanent account deletion in Settings after signing in again if required and confirming the request. The <Link to="/privacy#retention-and-deletion">Privacy Policy</Link> describes what deletion covers and how separate provider and backup retention may affect copies.</p>
      </>
    ),
  },
  {
    id: "law-and-contact", heading: "Applicable law and contact", content: (
      <p>Indian law applies to these Terms, subject to mandatory protections and remedies available to you under applicable law. For questions about the Terms, your account, or a grievance, contact Aditya Agarwal at <Contact />.</p>
    ),
  },
];

export function PrivacyPage() {
  return <PolicyDocument title="Privacy Policy" intro="How NexusAI handles your information and how to manage your data and permissions." sections={privacySections} />;
}

export function TermsPage() {
  return <PolicyDocument title="Terms of Service" intro="The terms for creating an account and using the NexusAI beta." sections={termsSections} />;
}
