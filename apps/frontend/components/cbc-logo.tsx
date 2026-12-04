import Image from 'next/image';

export function CbcLogo({ className, light = false }: { className: string; light?: boolean }) {
  return <Image
    className={className}
    src={light ? '/brand/cbc-logo-light-original.png' : '/brand/cbc-logo-dark-original.png'}
    width={1436}
    height={1832}
    sizes="(max-width: 800px) 80px, 160px"
    alt="Calgary Black Chambers"
    unoptimized
  />;
}
