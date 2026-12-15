import type { AnyAction } from 'redux';
import type {
  SimplifiedSchema,
  SimplifiedSchemaArrayType,
  SimplifiedSchemaDocumentType,
  SimplifiedSchemaType,
} from '@mongodb-js/mongodb-schema';

export function isAction<A extends AnyAction>(
  action: AnyAction,
  type: A['type']
): action is A {
  return action.type === type;
}

function isDocumentType(
  type: SimplifiedSchemaType
): type is SimplifiedSchemaDocumentType {
  return type.bsonType === 'Document';
}

function isArrayType(
  type: SimplifiedSchemaType
): type is SimplifiedSchemaArrayType {
  return type.bsonType === 'Array';
}

function processArraySchema(
  types: SimplifiedSchemaType[],
  result: Record<string, string>,
  prefix: string
): Record<string, string> {
  // We only consider the first bsonType for simplicity
  const firstType = types[0];
  if (!firstType) {
    return result;
  }
  if (isDocumentType(firstType)) {
    return processDocumentSchema(firstType.fields, result, `${prefix}.`);
  } else if (isArrayType(firstType)) {
    return processArraySchema(firstType.types, result, prefix);
  } else {
    result[prefix] = `${firstType.bsonType}[]`;
  }
  return result;
}

function processDocumentSchema(
  schema: SimplifiedSchema,
  result: Record<string, string>,
  prefix: string = ''
): Record<string, string> {
  for (const [key, value] of Object.entries(schema)) {
    const prefixedKey = `${prefix}${key}`;
    // We only consider the first bsonType for simplicity
    const firstType = value.types[0];
    if (!firstType) continue;
    if (isDocumentType(firstType)) {
      if (Object.keys(firstType.fields).length === 0) {
        result[prefixedKey] = 'Document';
      } else {
        processDocumentSchema(firstType.fields, result, `${prefixedKey}.`);
      }
    } else if (isArrayType(firstType)) {
      processArraySchema(firstType.types, result, prefixedKey);
    } else if (firstType.bsonType) {
      result[prefixedKey] = firstType.bsonType;
    }
  }
  return result;
}

/**
 * Flattens a schema representation into a flat object.
 */
export function flattenSchemaToObject(
  schema: SimplifiedSchema
): Record<string, string> {
  return processDocumentSchema(schema, {});
}
