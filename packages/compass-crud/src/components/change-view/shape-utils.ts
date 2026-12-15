import { getBsonType } from '@mongodb-js/hadron-type-checker';

export function isSimpleObject(value: unknown) {
  return (
    Object.prototype.toString.call(value) === '[object Object]' &&
    !getBsonType(value)
  );
}

export function getValueShape(value: unknown): 'array' | 'object' | 'leaf' {
  if (Array.isArray(value)) {
    return 'array';
  }
  if (isSimpleObject(value)) {
    return 'object';
  }
  return 'leaf';
}
