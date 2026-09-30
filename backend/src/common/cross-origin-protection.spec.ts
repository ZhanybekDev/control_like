import type { NextFunction, Request, Response } from 'express';
import {
  crossOriginProtection,
  isCrossOriginRequest,
} from './cross-origin-protection';

describe('isCrossOriginRequest', () => {
  const HOST = 'ssi-dev.com';

  it.each([
    ['same-origin', undefined],
    ['none', undefined],
    ['same-origin', 'https://evil.example'],
  ])(
    'should_trust_a_browser_that_says_sec_fetch_site_%s',
    (secFetchSite, origin) => {
      expect(isCrossOriginRequest({ secFetchSite, origin, host: HOST })).toBe(
        false,
      );
    },
  );

  it.each(['cross-site', 'same-site'])(
    'should_refuse_a_browser_that_says_sec_fetch_site_%s',
    (secFetchSite) => {
      expect(
        isCrossOriginRequest({
          secFetchSite,
          origin: 'https://ssi-dev.com',
          host: HOST,
        }),
      ).toBe(true);
    },
  );

  it('should_let_non_browser_clients_through', () => {
    expect(isCrossOriginRequest({ host: HOST })).toBe(false);
  });

  it('should_fall_back_to_origin_against_host_for_old_browsers', () => {
    expect(
      isCrossOriginRequest({ origin: 'https://ssi-dev.com', host: HOST }),
    ).toBe(false);
    expect(
      isCrossOriginRequest({ origin: 'https://evil.example', host: HOST }),
    ).toBe(true);
  });

  it('should_compare_the_port_as_part_of_the_host', () => {
    expect(
      isCrossOriginRequest({
        origin: 'http://10.80.10.128:8080',
        host: '10.80.10.128:8080',
      }),
    ).toBe(false);
    expect(
      isCrossOriginRequest({
        origin: 'http://10.80.10.128:9000',
        host: '10.80.10.128:8080',
      }),
    ).toBe(true);
  });

  it('should_refuse_an_origin_that_is_not_a_url', () => {
    expect(isCrossOriginRequest({ origin: 'null', host: HOST })).toBe(true);
  });

  it('should_refuse_an_origin_when_the_host_header_is_missing', () => {
    expect(isCrossOriginRequest({ origin: 'https://ssi-dev.com' })).toBe(true);
  });
});

describe('crossOriginProtection', () => {
  function call(
    method: string,
    headers: Record<string, string>,
  ): { next: jest.Mock; status: jest.Mock; json: jest.Mock } {
    const next = jest.fn();
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const request = {
      method,
      originalUrl: '/api/chat/rooms/7/messages',
      headers: { host: 'ssi-dev.com', ...headers },
    } as unknown as Request;
    const response = { status } as unknown as Response;
    crossOriginProtection(request, response, next as NextFunction);
    return { next, status, json };
  }

  it('should_refuse_a_cross_site_form_post_with_403', () => {
    const { next, status, json } = call('POST', {
      'sec-fetch-site': 'cross-site',
      origin: 'https://evil.example',
    });
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 403 }),
    );
  });

  it.each(['PUT', 'PATCH', 'DELETE'])(
    'should_refuse_a_cross_site_%s',
    (method) => {
      const { next } = call(method, { origin: 'https://evil.example' });
      expect(next).not.toHaveBeenCalled();
    },
  );

  it('should_let_our_own_post_through', () => {
    const { next, status } = call('POST', {
      'sec-fetch-site': 'same-origin',
      origin: 'https://ssi-dev.com',
    });
    expect(next).toHaveBeenCalled();
    expect(status).not.toHaveBeenCalled();
  });

  it.each(['GET', 'HEAD', 'OPTIONS'])(
    'should_not_check_a_safe_%s',
    (method) => {
      const { next } = call(method, { 'sec-fetch-site': 'cross-site' });
      expect(next).toHaveBeenCalled();
    },
  );
});
