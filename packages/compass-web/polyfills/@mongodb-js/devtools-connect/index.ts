import type {
  MongoClient as MongoClientClass,
  MongoClientOptions,
} from 'mongodb';

export function hookLogger() {
  /* no-op */
}
type DevtoolsOnlyOptionName =
  | 'proxy'
  | 'applyProxyToOIDC'
  | 'productDocsLink'
  | 'productName'
  | 'oidc'
  | 'parentState'
  | 'parentHandle';

export async function connectMongoClient(
  url: string,
  options: MongoClientOptions &
    Partial<Record<DevtoolsOnlyOptionName, unknown>>,
  logger: unknown,
  MongoClient: typeof MongoClientClass
) {
  // Remove options not understood by the plain Node.js driver
  delete options.proxy;
  delete options.applyProxyToOIDC;
  delete options.productDocsLink;
  delete options.productName;
  delete options.oidc;
  delete options.parentState;
  delete options.parentHandle;
  const client = new MongoClient(url, options);
  await client.connect();
  return {
    client,
    state: {
      getStateShareServer() {
        return Promise.resolve('Not Available');
      },
      oidcPlugin: {
        logger,
        serialize() {
          return Promise.resolve(undefined);
        },
      },
      destroy() {
        return Promise.resolve();
      },
    },
  };
}
