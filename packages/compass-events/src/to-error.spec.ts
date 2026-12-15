import vm from 'node:vm';
import { expect } from 'chai';
import { toError } from './to-error';

describe('toError', function () {
  it('returns errors unchanged', function () {
    const error = new TypeError('boom');
    expect(toError(error)).to.equal(error);
  });

  it('returns errors from another realm unchanged', function () {
    const error: unknown = vm.runInNewContext('new RangeError("boom")');
    expect(error).to.not.be.instanceOf(Error);
    expect(toError(error)).to.equal(error);
  });

  it('wraps a string, using it as the message', function () {
    const error = toError('boom');
    expect(error).to.be.instanceOf(Error);
    expect(error.message).to.equal('boom');
    expect(error.cause).to.equal('boom');
  });

  it('wraps an object with a string message, keeping its message', function () {
    const thrown = { message: 'boom', code: 42 };
    const error = toError(thrown);
    expect(error.message).to.equal('boom');
    expect(error.cause).to.equal(thrown);
  });

  it('wraps other values, describing them in the message', function () {
    expect(toError(undefined).message).to.equal(
      'Non-error value thrown: undefined'
    );
    expect(toError(42).cause).to.equal(42);
  });
});
