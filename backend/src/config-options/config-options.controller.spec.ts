import { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Request } from 'express';
import request from 'supertest';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { ConfigOptionsController } from './config-options.controller';
import { ConfigOptionsService } from './config-options.service';

describe('Configuration picklist and private subdivision details (HTTP)', () => {
  let app: INestApplication;
  const options = {
    findAll: jest.fn().mockResolvedValue([{ id: 1, value: 'Home' }]),
    findAllWithHeads: jest
      .fn()
      .mockResolvedValue([
        { id: 1, currentHead: { id: 10, fullName: 'Private Name' } },
      ]),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ConfigOptionsController],
      providers: [
        PermissionsGuard,
        { provide: ConfigOptionsService, useValue: options },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: unknown, next: () => void) => {
      if (req.headers.authorization === 'test-config-view') {
        req.user = { permissions: ['configuration.view'], isSuperuser: false };
      } else if (req.headers.authorization === 'test-unprivileged') {
        req.user = { permissions: [], isSuperuser: false };
      }
      next();
    });
    app.useGlobalGuards(module.get(PermissionsGuard, { strict: false }));
    await app.init();
  });
  afterAll(async () => {
    if (app) await app.close();
  });

  it('keeps anonymous picklists free of employee details', async () => {
    const response = await request(app.getHttpServer() as Server)
      .get('/config-options')
      .expect(200);
    expect(response.body).toEqual([{ id: 1, value: 'Home' }]);
    expect(options.findAllWithHeads).not.toHaveBeenCalled();
  });
  it('rejects anonymous and unprivileged requests for employee details', async () => {
    await request(app.getHttpServer() as Server)
      .get('/config-options/details')
      .expect(403);
    await request(app.getHttpServer() as Server)
      .get('/config-options/details')
      .set('Authorization', 'test-unprivileged')
      .expect(403);
  });
  it('returns details only with configuration permission', async () => {
    const response = await request(app.getHttpServer() as Server)
      .get('/config-options/details')
      .set('Authorization', 'test-config-view')
      .expect(200);
    expect(response.body).toEqual([
      { id: 1, currentHead: { id: 10, fullName: 'Private Name' } },
    ]);
  });
});
