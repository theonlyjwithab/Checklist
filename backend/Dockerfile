FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY packliste/ packliste/
RUN useradd --uid 1000 app && install -d -o app /data
USER app
ENV PACKLISTE_DB=/data/packliste.db PYTHONUNBUFFERED=1
VOLUME /data
# Genau ein Prozess: Live-Änderungen und die Passwortsperre setzen das voraus.
# Der Port ist nur für den Webserver erreichbar, deshalb gilt dessen Angabe zur IP-Adresse.
CMD ["uvicorn", "packliste.app:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*", "--timeout-graceful-shutdown", "3"]
