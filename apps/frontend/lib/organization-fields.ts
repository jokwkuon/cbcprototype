export const fieldKinds = {
  text: 'Text',
  long_text: 'Long text',
  number: 'Number',
  date: 'Date',
  boolean: 'Yes or no',
} as const;

export type FieldKind = keyof typeof fieldKinds;
export type OrganizationField = {
  id: string;
  label: string;
  kind: FieldKind;
  position: number;
  archived: boolean;
};
