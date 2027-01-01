# À construire depuis la racine du dépôt :
#   docker build -f data/src/api/Dockerfile -t byte-fraud-engine .
FROM python:3.12-slim
WORKDIR /app
COPY data/requirements-api.txt data/requirements-api.txt
RUN pip install --no-cache-dir -r data/requirements-api.txt
COPY docs/contracts docs/contracts
COPY data/__init__.py data/__init__.py
COPY data/src data/src
ENV CONTRACT_DIR=/app/docs/contracts/dev-data-v1
EXPOSE 8000
USER nobody
CMD ["uvicorn", "data.src.api.main:app", "--host", "0.0.0.0", "--port", "8000"]
