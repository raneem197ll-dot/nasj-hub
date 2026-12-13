FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 fonts-noto-core fontconfig libharfbuzz-subset0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py schema.sql published.html clubs.json ./
COPY public public
COPY Example.sqlite ./
RUN python build.py && python test_flow.py
ENV NASJ_DEMO=1 NASJ_LOOPBACK_CONTAINER=1 NASJ_DB=/app/private/demo.sqlite
CMD ["sh","-c","python bootstrap.py && exec python -m uvicorn app:app --host 0.0.0.0 --port 8765 --no-proxy-headers --no-access-log"]
