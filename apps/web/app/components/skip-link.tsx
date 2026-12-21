export function SkipLink({ to }: { to: string }) {
  return (
    <a className="skip" href={`#${to}`}>
      Ir para o conteúdo
    </a>
  );
}
