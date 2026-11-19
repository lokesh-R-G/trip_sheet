import psycopg2

conn = psycopg2.connect('postgresql://postgres:Ids%21%40%232024@127.0.0.1:5432/trip')
cur = conn.cursor()

print('=== 1. Check migrations ===')
cur.execute('SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY finished_at')
for r in cur.fetchall():
    print(r)

print('\n=== 2. Check table columns for driver_statutory_profiles ===')
cur.execute("""
    SELECT column_name, data_type, is_nullable, column_default 
    FROM information_schema.columns 
    WHERE table_name = 'driver_statutory_profiles'
""")
for r in cur.fetchall():
    print(r)

print('\n=== 3. Check table columns for salary_components ===')
cur.execute("""
    SELECT column_name, data_type, is_nullable, column_default 
    FROM information_schema.columns 
    WHERE table_name = 'salary_components'
""")
for r in cur.fetchall():
    print(r)

print('\n=== 4. Check foreign keys and constraints for driver_statutory_profiles ===')
cur.execute("""
    SELECT conname, contype, pg_get_constraintdef(c.oid)
    FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE conrelid = 'driver_statutory_profiles'::regclass
""")
for r in cur.fetchall():
    print(r)

print('\n=== 5. Check indexes for driver_statutory_profiles ===')
cur.execute("""
    SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'driver_statutory_profiles'
""")
for r in cur.fetchall():
    print(r)

print('\n=== 6. Check columns for driver_attendances ===')
cur.execute("""
    SELECT column_name, data_type, is_nullable, column_default 
    FROM information_schema.columns 
    WHERE table_name = 'driver_attendances' AND column_name = 'leave_classification'
""")
for r in cur.fetchall():
    print(r)

print('\n=== 7. Check columns for payroll_records ===')
cur.execute("""
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'payroll_records'
    ORDER BY ordinal_position
""")
for r in cur.fetchall():
    print(r)

print('\n=== 8. Check columns for payroll_runs ===')
cur.execute("""
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'payroll_runs'
    ORDER BY ordinal_position
""")
for r in cur.fetchall():
    print(r)

print('\n=== 9. Check existing record counts ===')
for t in ['drivers', 'salary_structures', 'salary_components', 'driver_salary_assignments', 'driver_attendances']:
    cur.execute(f'SELECT count(*) FROM "{t}"')
    print(f'{t}: {cur.fetchone()[0]}')

print('\n=== 10. Check driver identity in Driver and TLCM ===')
cur.execute('SELECT id, driver_number, full_name, status FROM drivers LIMIT 3')
for r in cur.fetchall():
    print('Driver sample:', r)

conn.close()
