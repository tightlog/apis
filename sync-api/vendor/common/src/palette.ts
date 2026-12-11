export interface PreviewPalette {
  surface: string;
  surfaceRaised: string;
  primary: string;
  onPrimary: string;
  brandSoft: string;
  text: string;
  secondaryText: string;
  shadow: string;
}

export const PREVIEW_PALETTE = {
  light: {
    surface: '#FBFAF6',
    surfaceRaised: '#FFFFFF',
    primary: '#1F7A50',
    onPrimary: '#FFFFFF',
    brandSoft: 'rgba(31, 122, 80, 0.12)',
    text: '#182420',
    secondaryText: '#586961',
    shadow: 'rgba(20, 30, 24, 0.25)',
  },
  dark: {
    surface: '#0D1512',
    surfaceRaised: '#18211C',
    primary: '#4FBE82',
    onPrimary: '#05130C',
    brandSoft: 'rgba(79, 190, 130, 0.16)',
    text: '#F1F4F1',
    secondaryText: '#A7B0AA',
    shadow: 'rgba(0, 0, 0, 0.55)',
  },
} satisfies Record<'light' | 'dark', PreviewPalette>;
