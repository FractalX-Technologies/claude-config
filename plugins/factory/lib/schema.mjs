// Checks a value against a JSON Schema, for the subset factory.schema.json uses (type, required, properties,
// patternProperties, additionalProperties, items, enum, pattern, minLength, minItems, minimum, maximum,
// exclusiveMinimum, $ref into $defs): the kit has no npm dependencies. Returns one line per problem, empty when valid.
const TYPES = {
  object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
  array: Array.isArray,
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  integer: Number.isInteger,
  boolean: (v) => typeof v === 'boolean',
};

export function validate(value, schema, root = schema, at = '') {
  if (schema.$ref) return validate(value, root.$defs[schema.$ref.replace('#/$defs/', '')], root, at);
  const where = at || '(the file)';
  if (schema.enum && !schema.enum.includes(value)) return [`${where}: ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`];
  if (schema.type && !TYPES[schema.type](value)) return [`${where}: should be ${schema.type === 'integer' ? 'an' : 'a'} ${schema.type}`];
  const problems = [];
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) problems.push(`${where}: should not be empty`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) problems.push(`${where}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) problems.push(`${where}: should be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) problems.push(`${where}: should be at most ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) problems.push(`${where}: should be more than ${schema.exclusiveMinimum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) problems.push(`${where}: needs at least ${schema.minItems}`);
    if (schema.items) value.forEach((v, i) => problems.push(...validate(v, schema.items, root, `${at}[${i}]`)));
  }
  if (TYPES.object(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) problems.push(`${where}: missing ${key}`);
    for (const [key, v] of Object.entries(value)) {
      const path = at ? `${at}.${key}` : key;
      const own = schema.properties?.[key];
      const byPattern = Object.entries(schema.patternProperties ?? {}).find(([p]) => new RegExp(p).test(key))?.[1];
      if (own || byPattern) problems.push(...validate(v, own ?? byPattern, root, path));
      else if (schema.additionalProperties === false) problems.push(`${path}: not a field factory.yml has`);
    }
  }
  return problems;
}
