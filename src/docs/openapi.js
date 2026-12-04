// Served at /api-docs
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const arrayOf = (schema) => ({ type: 'array', items: schema });
const json = (schema, example) => ({ content: { 'application/json': { schema, ...(example && { example }) } } });
const ok = (description, schema) => ({ description, ...json(schema) });
const errorResponse = (message) => ({ description: message, ...json(ref('Error'), { error: message }) });
const validationError = { $ref: '#/components/responses/ValidationError' };

const string = { type: 'string' };
const integer = { type: 'integer' };
const number = { type: 'number' };
const dateTime = { type: 'string', format: 'date-time' };
const strings = arrayOf(string);
const queryParam = (name, schema, extra = {}) => ({ name, in: 'query', schema, ...extra });

const spec = {
  openapi: '3.0.3',
  info: {
    title: 'Policy API',
    version: '1.0.0',
    description: 'Rate limited per IP (defaults): 100 requests/min overall, 5 uploads/min, 20 new schedules/min.',
  },
  tags: [{ name: 'Upload' }, { name: 'Policies' }, { name: 'Messages' }, { name: 'Health' }],
  paths: {
    '/api/upload': {
      post: {
        tags: ['Upload'],
        summary: 'Import a CSV / XLSX sheet (max 50 MB)',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
            },
          },
        },
        responses: {
          201: ok('Import summary', ref('ImportSummary')),
          400: errorResponse('Only .csv, .xlsx or .xls files are allowed'),
        },
      },
    },

    '/api/policies/search': {
      get: {
        tags: ['Policies'],
        summary: 'Find policies by user name (partial, case-insensitive)',
        parameters: [queryParam('username', string, { required: true, example: 'lura' })],
        responses: {
          200: ok('Matching users with accounts and policies', ref('SearchResult')),
          400: validationError,
          404: errorResponse('No user found matching "xyz"'),
        },
      },
    },

    '/api/policies/aggregate': {
      get: {
        tags: ['Policies'],
        summary: 'Policy totals per user',
        parameters: [
          queryParam('username', string),
          queryParam('page', { type: 'integer', minimum: 1, default: 1 }),
          queryParam('limit', { type: 'integer', minimum: 1, maximum: 200, default: 20 }),
        ],
        responses: { 200: ok('One page of users', ref('AggregateResult')), 400: validationError },
      },
    },

    '/api/messages/schedule': {
      post: {
        tags: ['Messages'],
        summary: 'Schedule a weekly message',
        description: 'The message is inserted every `day` at `time` until the schedule is stopped.',
        requestBody: {
          required: true,
          ...json(ref('ScheduleRequest'), { message: 'Renewal reminder', day: 'Monday', time: '09:30' }),
        },
        responses: {
          201: ok('Schedule created', { type: 'object', properties: { message: string, schedule: ref('Schedule') } }),
          400: validationError,
        },
      },
    },

    '/api/messages/schedule/{id}': {
      delete: {
        tags: ['Messages'],
        summary: 'Stop a schedule',
        parameters: [{ name: 'id', in: 'path', required: true, schema: string }],
        responses: {
          200: ok('Schedule stopped', { type: 'object', properties: { message: string, schedule: ref('Schedule') } }),
          400: validationError,
          404: errorResponse('Schedule not found'),
        },
      },
    },

    '/api/messages/scheduled': {
      get: {
        tags: ['Messages'],
        summary: 'List schedules',
        responses: { 200: ok('Schedules', arrayOf(ref('Schedule'))) },
      },
    },

    '/api/messages': {
      get: {
        tags: ['Messages'],
        summary: 'List inserted messages (newest first)',
        parameters: [
          queryParam('scheduleId', string),
          queryParam('limit', { type: 'integer', minimum: 1, maximum: 500, default: 100 }),
        ],
        responses: { 200: ok('Messages', arrayOf(ref('Message'))), 400: validationError },
      },
    },

    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Server pid and current CPU usage',
        responses: { 200: ok('OK', ref('Health')) },
      },
    },

    '/api/debug/cpu-burn': {
      get: {
        tags: ['Health'],
        summary: 'Push CPU to ~100% to test the auto restart (needs ENABLE_CPU_TEST=true)',
        parameters: [queryParam('seconds', { type: 'integer', minimum: 1, maximum: 60, default: 10 })],
        responses: { 200: ok('Started', { type: 'object', properties: { message: string } }), 404: errorResponse('Route not found') },
      },
    },
  },

  components: {
    responses: {
      ValidationError: {
        description: 'Invalid input',
        ...json(ref('Error'), { error: 'Invalid request query', details: [{ field: 'username', message: 'username is required' }] }),
      },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: { error: string, details: arrayOf({ type: 'object', properties: { field: string, message: string } }) },
      },

      ImportSummary: {
        type: 'object',
        properties: {
          message: string,
          file: string,
          rowsInFile: integer,
          rowsImported: integer,
          rowsSkipped: integer,
          skipped: arrayOf({ type: 'object', properties: { line: integer, missing: strings } }),
          collections: {
            type: 'object',
            properties: {
              agents: integer,
              lobs: integer,
              carriers: integer,
              users: integer,
              accounts: integer,
              policiesInserted: integer,
              policiesUpdated: integer,
            },
          },
          durationMs: integer,
        },
      },

      User: {
        type: 'object',
        properties: {
          _id: string,
          firstName: string,
          email: string,
          dob: dateTime,
          address: string,
          phone: string,
          state: string,
          zipCode: string,
          gender: string,
          userType: string,
        },
      },

      Policy: {
        type: 'object',
        properties: {
          policyNumber: string,
          policyStartDate: dateTime,
          policyEndDate: dateTime,
          premiumAmount: number,
          policyType: string,
          category: string,
          carrier: string,
          agent: string,
        },
      },

      SearchResult: {
        type: 'object',
        properties: {
          count: integer,
          results: arrayOf({
            type: 'object',
            properties: { user: ref('User'), accounts: strings, policies: arrayOf(ref('Policy')) },
          }),
        },
      },

      AggregateResult: {
        type: 'object',
        properties: {
          page: integer,
          limit: integer,
          totalUsers: integer,
          data: arrayOf({
            type: 'object',
            properties: {
              userId: string,
              firstName: string,
              email: string,
              totalPolicies: integer,
              totalPremium: number,
              firstPolicyStart: dateTime,
              lastPolicyEnd: dateTime,
              categories: strings,
              carriers: strings,
              policies: arrayOf(ref('Policy')),
            },
          }),
        },
      },

      ScheduleRequest: {
        type: 'object',
        required: ['message', 'day', 'time'],
        properties: {
          message: string,
          day: { type: 'string', enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
          time: { type: 'string', example: '09:30' },
          timeZone: { type: 'string', example: 'Asia/Kolkata', description: 'Default: server time zone' },
        },
      },

      Schedule: {
        type: 'object',
        properties: {
          id: string,
          message: string,
          day: string,
          time: string,
          timeZone: string,
          active: { type: 'boolean' },
          nextRunAt: { ...dateTime, nullable: true },
          nextRunAtLocal: { type: 'string', nullable: true, example: '2026-12-07T09:30:00+05:30[Asia/Kolkata]' },
          lastRunAt: { ...dateTime, nullable: true },
          runCount: integer,
          createdAt: dateTime,
        },
      },

      Message: {
        type: 'object',
        properties: { _id: string, message: string, scheduledFor: dateTime, scheduledMessageId: string, createdAt: dateTime },
      },

      Health: {
        type: 'object',
        properties: {
          status: string,
          pid: integer,
          uptimeSec: integer,
          cpu: {
            type: 'object',
            properties: { percent: number, systemLoad1m: number, memoryMB: integer, at: dateTime, limit: number },
          },
        },
      },
    },
  },
};

// Every route except health can answer 429
for (const [path, methods] of Object.entries(spec.paths)) {
  if (path === '/api/health') continue;
  for (const operation of Object.values(methods)) {
    operation.responses[429] = errorResponse('Too many requests, please try again later');
  }
}

export default spec;
