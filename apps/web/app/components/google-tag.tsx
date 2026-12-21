const inline = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
`;

export function GoogleTag() {
  return (
    <>
      <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-5RGXKTBG" />
      <script dangerouslySetInnerHTML={{ __html: inline }} />
    </>
  );
}
