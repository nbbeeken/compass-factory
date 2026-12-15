import { expect } from 'chai';
import {
  deserializeErrorFromIpc,
  serializeErrorForIpc,
} from './serialized-error';

describe('serializeErrorForIpc', function () {
  it('keep own properties of an Error', function () {
    const err: Error & { code?: number } = new Error('boom');
    err.code = 42;
    const result = deserializeErrorFromIpc(serializeErrorForIpc(err));
    expect(result).to.be.instanceOf(Error);
    expect(result.message).to.equal('boom');
    expect(result).to.have.property('code', 42);
  });

  it('keep own properties of a plain object rejection', function () {
    const result = deserializeErrorFromIpc(
      serializeErrorForIpc({ message: 'boom', code: 42 })
    );
    expect(result).to.be.instanceOf(Error);
    expect(result.message).to.equal('boom');
    expect(result).to.have.property('code', 42);
  });
});
