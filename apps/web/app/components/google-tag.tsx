const inline = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
`;

export function GoogleTag() {
  return (
    <>
      <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-5RGXKTBG" />
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant from this file */}
      <script dangerouslySetInnerHTML={{ __html: inline }} />
    </>
  );
}
