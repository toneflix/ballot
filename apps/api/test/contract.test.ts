import contract from '@ballot/api-client/openapi.json';
import { expect, it } from 'vitest';
import { api } from './helpers';

it('serves the committed OpenAPI contract', async () => {
  const response = await api('/openapi.json');

  expect(await response.json()).toEqual(contract);
});
