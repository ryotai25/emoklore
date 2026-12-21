const { SchemaField } = foundry.data.fields;

/** スキーマの入れ子を引く。`getField` は DataField 止まりなので、SchemaField であることを確かめる */
export const fieldsOf = (
  schema: foundry.data.fields.SchemaField,
  path: string,
): Record<string, foundry.data.fields.DataField> => {
  const field = schema.getField(path);
  if (!(field instanceof SchemaField)) throw new Error(`emoklore | ${path} は SchemaField でない`);

  return field.fields;
};
