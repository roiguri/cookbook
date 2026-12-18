FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HEALTH_FILE=/tmp/healthy \
    SOCIAL_TMP_DIR=/tmp/cookbook-social-import

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY extractor.py worker.py ./

RUN useradd --create-home --uid 1000 worker \
    && mkdir -p /tmp/cookbook-social-import \
    && chown -R 1000:1000 /app /tmp/cookbook-social-import

USER 1000

HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=25s \
  CMD python -c "import os, sys, time; p=os.environ.get('HEALTH_FILE','/tmp/healthy'); sys.exit(0 if os.path.exists(p) and (time.time()-os.path.getmtime(p))<90 else 1)"

CMD ["python", "worker.py"]
