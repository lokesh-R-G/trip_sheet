import psycopg2

conn = psycopg2.connect('postgresql://postgres:Ids%21%40%232024@127.0.0.1:5432/trip')
cur = conn.cursor()

cur.execute("""
    SELECT s.name as struct_name, c.name as comp_name, c.type, c.amount_or_percentage, 
           c.attendance_dependent, c.include_in_gross, c.pf_applicable, c.esi_applicable, c.pt_applicable
    FROM salary_components c
    JOIN salary_structures s ON s.id = c.salary_structure_id
    ORDER BY s.name, c.type, c.name
""")
rows = cur.fetchall()
print(f"Total salary components across all structures: {len(rows)}")
for r in rows:
    print(r)

conn.close()
