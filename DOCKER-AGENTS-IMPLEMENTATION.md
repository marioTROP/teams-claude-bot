# Docker Compose Agent Implementation Guide

## Current Status (December 2025)

**YES, IT'S IMPLEMENTED!** Docker Compose v2.38.0+ includes the `models` top-level element and MCP Gateway support.

Your Docker version: **v2.39.2** ✅ (Supports agent features)

## Quick Start

### 1. Basic Agent with Local Model

```bash
# Create minimal agent
cat > compose.yaml <<EOF
services:
  agent:
    image: python:3.11
    command: python -c "print('Agent running')"
    models:
      - llama
    environment:
      MODEL_URL: \${MODEL_RUNNER_URL}

models:
  llama:
    model: ollama/llama3:latest
    context_size: 4096
EOF

# Run it
docker compose up
```

### 2. Agent with MCP Gateway (Tools Access)

```bash
# Pull MCP Gateway
docker pull docker/mcp-gateway:latest

# Create agent with tools
cat > compose.yaml <<EOF
services:
  agent:
    image: your-agent:latest
    environment:
      MCPGATEWAY_ENDPOINT: http://mcp-gateway:8811/sse
    depends_on:
      - mcp-gateway

  mcp-gateway:
    image: docker/mcp-gateway:latest
    use_api_socket: true
    command:
      - --transport=sse
      - --servers=github,duckduckgo
EOF

docker compose up
```

## Implementation Patterns

### Pattern 1: Single Agent
```yaml
services:
  agent:
    image: agent:latest
    models:
      - gpt4
models:
  gpt4:
    model: openai/gpt-4
```

### Pattern 2: Multi-Agent Orchestra
```yaml
services:
  coordinator:
    models: [orchestrator]
    environment:
      WORKERS: worker1,worker2
  
  worker1:
    models: [executor]
  
  worker2:
    models: [executor]

models:
  orchestrator:
    model: anthropic/claude-3
  executor:
    model: meta/codellama
```

### Pattern 3: Agent + Tools (MCP)
```yaml
services:
  agent:
    depends_on: [mcp-gateway]
    environment:
      MCP_ENDPOINT: http://mcp-gateway:8811/sse
  
  mcp-gateway:
    image: docker/mcp-gateway:latest
    command: [--servers=github,jira,slack]
```

## Different Instance Implementations

### 1. **Local Development**
```bash
# Use Ollama for local models
docker run -d -v ollama:/root/.ollama -p 11434:11434 ollama/ollama
docker compose -f compose.dev.yaml up
```

### 2. **Cloud Deployment (AWS/Azure)**
```bash
# Use Docker Offload for GPU
docker compose -f compose.prod.yaml up --x-offload
```

### 3. **Kubernetes Migration**
```bash
# Convert compose to K8s
kompose convert -f docker-compose-agents.yml
kubectl apply -f .
```

### 4. **CI/CD Pipeline**
```yaml
# GitHub Actions
- name: Deploy Agents
  run: |
    docker compose -f compose.yaml up -d
    docker compose ps
```

### 5. **Hybrid (Local + Cloud)**
```yaml
services:
  local-agent:
    models: [local-llm]
  
  cloud-agent:
    x-docker-offload:
      enabled: true
    models: [cloud-llm]
```

## Testing Your Setup

```bash
# 1. Check models support
docker compose config --models

# 2. Validate compose file
docker compose -f docker-compose-agents.yml config

# 3. Test MCP Gateway
docker run --rm docker/mcp-gateway:latest --help

# 4. Run example agent
cd /tmp/compose-for-agents/adk
docker compose up
```

## Troubleshooting

### Models Not Loading
```bash
# Ensure Docker Desktop has AI features enabled
# Settings > Features in development > Enable AI features
```

### MCP Gateway Issues
```bash
# Check if use_api_socket is enabled
docker info | grep "API Socket"
```

### GPU Support
```bash
# For NVIDIA GPUs
docker run --rm --gpus all nvidia/cuda:11.8.0-base-ubuntu22.04 nvidia-smi
```

## Production Checklist

- [ ] Docker Compose v2.38.0+ installed
- [ ] MCP Gateway image pulled
- [ ] Models defined in compose.yaml
- [ ] Environment variables configured
- [ ] Secrets management setup
- [ ] Health checks defined
- [ ] Resource limits set
- [ ] Logging configured
- [ ] Monitoring enabled

## Resources

- [Official Examples](https://github.com/docker/compose-for-agents)
- [MCP Gateway Docs](https://docs.docker.com/ai/mcp-gateway/)
- [Models Reference](https://docs.docker.com/reference/compose-file/models/)
- [Docker Offload](https://docs.docker.com/ai/offload/)