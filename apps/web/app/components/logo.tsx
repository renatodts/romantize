interface LogoProps {
  src: string;
  /** Leave empty where the brand name is already in the text beside it. */
  alt?: string;
  className?: string;
}

export function Logo({ src, alt = "Romantize", className }: LogoProps) {
  return <img className={className} src={src} alt={alt} width="1131" height="1079" />;
}
