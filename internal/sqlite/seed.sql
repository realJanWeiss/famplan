-- Development household seed. The statements are intentionally idempotent so
-- the application can run them after every startup without changing existing
-- accounts or memberships.

INSERT OR IGNORE INTO units (code, name, symbol, dimension, base_multiplier) VALUES
    ('mg', 'Milligram', 'mg', 'mass', 0.001),
    ('g', 'Gram', 'g', 'mass', 1),
    ('kg', 'Kilogram', 'kg', 'mass', 1000),
    ('ml', 'Milliliter', 'ml', 'volume', 1),
    ('cl', 'Centiliter', 'cl', 'volume', 10),
    ('l', 'Liter', 'l', 'volume', 1000),
    ('tsp', 'Teaspoon', 'tsp', 'volume', 5),
    ('tbsp', 'Tablespoon', 'tbsp', 'volume', 15),
    ('piece', 'Piece', 'pc', 'count', 1),
    ('pcs', 'Pieces', 'pcs', 'count', 1),
    ('dozen', 'Dozen', 'dozen', 'count', 12);

INSERT INTO households (name, timezone, created_at)
SELECT 'Famplan Family', 'Europe/Vienna', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE NOT EXISTS (
    SELECT 1 FROM households WHERE name = 'Famplan Family'
);

INSERT INTO users (username, display_name, password_hash, created_at, updated_at)
SELECT 'jan', 'Jan', '$argon2id$v=19$m=65536,t=3,p=2$+I/kIwKHZUXul/gg5M+dUQ$hCsNaAy3jEKDfgMR7XlRlUQKlZZJ4iJu/8rKMnf/gAk',
       strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE NOT EXISTS (
    SELECT 1 FROM users WHERE username = 'jan'
);

INSERT INTO users (username, display_name, password_hash, created_at, updated_at)
SELECT 'lena', 'Lena', '$argon2id$v=19$m=65536,t=3,p=2$KUHWTSD4Yzw4KvLuXfAGOw$s84tjA7ByJX/EFm8Oqtu8Rgzl8hh8Hkpo2WYbDaKOuI',
       strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE NOT EXISTS (
    SELECT 1 FROM users WHERE username = 'lena'
);

INSERT INTO users (username, display_name, password_hash, created_at, updated_at)
SELECT 'mathilda', 'Mathilda', '$argon2id$v=19$m=65536,t=3,p=2$M2AhelD3SIk3w1kKHn5FEQ$Q8ETR3DXn1JhHdQt0xjNxarwkQnzAes2RkpAGY0raKk',
       strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE NOT EXISTS (
    SELECT 1 FROM users WHERE username = 'mathilda'
);

INSERT INTO household_members (household_id, user_id, role)
SELECT h.id, u.id, 'member'
FROM households h
JOIN users u ON u.username = 'jan'
WHERE h.name = 'Famplan Family'
  AND NOT EXISTS (
      SELECT 1 FROM household_members hm
      WHERE hm.household_id = h.id AND hm.user_id = u.id
  );

INSERT INTO household_members (household_id, user_id, role)
SELECT h.id, u.id, 'member'
FROM households h
JOIN users u ON u.username = 'lena'
WHERE h.name = 'Famplan Family'
  AND NOT EXISTS (
      SELECT 1 FROM household_members hm
      WHERE hm.household_id = h.id AND hm.user_id = u.id
  );

INSERT INTO household_members (household_id, user_id, role)
SELECT h.id, u.id, 'member'
FROM households h
JOIN users u ON u.username = 'mathilda'
WHERE h.name = 'Famplan Family'
  AND NOT EXISTS (
      SELECT 1 FROM household_members hm
      WHERE hm.household_id = h.id AND hm.user_id = u.id
  );
