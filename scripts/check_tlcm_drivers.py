import psycopg2

try:
    conn = psycopg2.connect('postgresql://postgres:Ids%21%40%232024@127.0.0.1:5432/tlcm1')
    cur = conn.cursor()
    cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")
    print("TLCM tables:", [r[0] for r in cur.fetchall()])
    conn.close()
except Exception as e:
    print("TLCM error:", e)
