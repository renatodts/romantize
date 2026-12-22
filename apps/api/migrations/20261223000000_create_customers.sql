-- The accounts of customers, apart from the team's: nothing here opens the panel. The columns in quotes are
-- the ones Better Auth 1.7 uses.
CREATE TABLE customers (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  -- Whether whoever has the password also has the mailbox.
  "emailVerified" boolean NOT NULL DEFAULT false,
  "image" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  whatsapp text NOT NULL DEFAULT '',
  cpf text NOT NULL DEFAULT ''
);

CREATE TABLE customer_sessions (
  "id" text PRIMARY KEY,
  "expiresAt" timestamptz NOT NULL,
  "token" text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "userId" text NOT NULL REFERENCES customers ("id") ON DELETE CASCADE
);
CREATE INDEX customer_sessions_user ON customer_sessions ("userId");

CREATE TABLE customer_logins (
  "id" text PRIMARY KEY,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "userId" text NOT NULL UNIQUE REFERENCES customers ("id") ON DELETE CASCADE,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  -- Only its hash.
  "password" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

-- Null for an order made without an account. The order keeps its own copy of everything, so it outlives the account.
ALTER TABLE orders ADD COLUMN customer_id text REFERENCES customers ("id") ON DELETE SET NULL;
CREATE INDEX orders_customer_id ON orders (customer_id);
CREATE INDEX orders_email ON orders (email);
