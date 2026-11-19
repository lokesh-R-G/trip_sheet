import psycopg2

conn = psycopg2.connect('postgresql://postgres:Ids%21%40%232024@127.0.0.1:5432/trip')
cur = conn.cursor()

print("=== 1. Active Drivers Count ===")
cur.execute("SELECT count(*) FROM drivers WHERE status = 'active'")
active_drivers_count = cur.fetchone()[0]
print(f"Active drivers: {active_drivers_count}")

print("\n=== 2. Active Drivers with Valid Active Salary Structure Assignment ===")
cur.execute("""
    SELECT d.id, d.driver_number, d.full_name, d.status,
           dsa.id as assignment_id, dsa.effective_from, dsa.effective_to, dsa.status as assign_status,
           s.name as struct_name
    FROM drivers d
    LEFT JOIN driver_salary_assignments dsa ON dsa.driver_id = d.id AND dsa.status = 'active'
    LEFT JOIN salary_structures s ON s.id = dsa.salary_structure_id
    WHERE d.status = 'active'
""")
rows = cur.fetchall()
drivers_with_assignment = [r for r in rows if r[4] is not None]
drivers_without_assignment = [r for r in rows if r[4] is None]

print(f"Active drivers with active salary assignment: {len(drivers_with_assignment)}")
print(f"Active drivers WITHOUT salary assignment: {len(drivers_without_assignment)}")

if drivers_without_assignment:
    print("\nSample Active Drivers without Assignment (first 5):")
    for r in drivers_without_assignment[:5]:
        print(f"  ID: {r[0]} | Number: {r[1]} | Name: {r[2]}")

print("\n=== 3. Overlapping or Inconsistent Assignments ===")
cur.execute("""
    SELECT driver_id, count(*) 
    FROM driver_salary_assignments 
    WHERE status = 'active'
    GROUP BY driver_id 
    HAVING count(*) > 1
""")
overlapping = cur.fetchall()
print(f"Drivers with multiple active salary assignments: {len(overlapping)}")

print("\n=== 4. Salary Structures Summary ===")
cur.execute("""
    SELECT s.id, s.name, s.code, s.effective_date, s.is_active, count(c.id) as component_count
    FROM salary_structures s
    LEFT JOIN salary_components c ON c.salary_structure_id = s.id
    GROUP BY s.id, s.name, s.code, s.effective_date, s.is_active
""")
for s in cur.fetchall():
    print(f"Structure: {s[1]} ({s[2]}) | Active: {s[4]} | Components: {s[5]}")

conn.close()
