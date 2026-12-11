import http from 'http';
import { ContainerItem, ContainerPort, ContainerState, ContainerHealth, ContainerStats } from '@/types/container';
import { findPreset, getIconUrl } from './presets';

interface RawDockerPort {
  IP?: string;
  PrivatePort: number;
  PublicPort?: number;
  Type: string;
}

interface RawDockerContainer {
  Id: string;
  Names: string[];
  Image: string;
  Created: number;
  State: string;
  Status: string;
  Ports: RawDockerPort[];
  Labels?: Record<string, string>;
}

export class DockerClient {
  private socketPath: string | null = null;
  private httpHost: string | null = null;
  private httpPort: number = 2375;

  constructor() {
    const envDockerHost = process.env.DOCKER_HOST;
    if (envDockerHost) {
      if (envDockerHost.startsWith('unix://')) {
        this.socketPath = envDockerHost.replace('unix://', '');
      } else if (envDockerHost.startsWith('tcp://') || envDockerHost.startsWith('http://')) {
        const urlStr = envDockerHost.replace('tcp://', 'http://');
        try {
          const parsed = new URL(urlStr);
          this.httpHost = parsed.hostname;
          this.httpPort = parsed.port ? parseInt(parsed.port, 10) : 2375;
        } catch {
          this.socketPath = '/var/run/docker.sock';
        }
      } else {
        this.socketPath = envDockerHost;
      }
    } else {
      // Default to standard Linux/Unraid docker socket
      if (process.platform === 'win32') {
        this.socketPath = '//./pipe/docker_engine';
      } else {
        this.socketPath = '/var/run/docker.sock';
      }
    }
  }

  private request<T>(path: string, method: string = 'GET', timeoutMs: number = 4000): Promise<T> {
    return new Promise((resolve, reject) => {
      const options: http.RequestOptions = {
        method,
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'Unraid-Status-Dashboard/1.0',
        },
      };

      if (this.httpHost) {
        options.host = this.httpHost;
        options.port = this.httpPort;
        options.path = path;
      } else if (this.socketPath) {
        options.socketPath = this.socketPath;
        options.path = path;
      } else {
        return reject(new Error('No Docker connection configuration available'));
      }

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try {
              if (!data) {
                resolve({} as T);
              } else {
                resolve(JSON.parse(data) as T);
              }
            } catch {
              resolve(data as unknown as T);
            }
          } else {
            reject(new Error(`Docker API returned status ${res.statusCode}: ${data}`));
          }
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Docker request timed out after ${timeoutMs}ms`));
      });

      req.on('error', (err) => {
        reject(err);
      });

      req.end();
    });
  }

  public async ping(): Promise<{ connected: boolean; version?: string; source: 'socket' | 'tcp' | 'none' }> {
    try {
      const info = await this.request<{ Version?: string }>('/version', 'GET', 2500);
      return {
        connected: true,
        version: info.Version || 'Docker Engine',
        source: this.httpHost ? 'tcp' : 'socket',
      };
    } catch {
      return {
        connected: false,
        source: 'none',
      };
    }
  }

  public async listContainers(unraidHost: string = '192.168.0.180'): Promise<ContainerItem[]> {
    const rawContainers = await this.request<RawDockerContainer[]>('/containers/json?all=1');

    return rawContainers.map((raw) => {
      // Docker container names start with /
      const rawName = raw.Names && raw.Names.length > 0 ? raw.Names[0].replace(/^\//, '') : raw.Id.substring(0, 12);
      const image = raw.Image || '';

      const preset = findPreset(rawName, image);

      // Parse ports
      const ports: ContainerPort[] = (raw.Ports || []).map((p) => ({
        privatePort: p.PrivatePort,
        publicPort: p.PublicPort,
        type: (p.Type || 'tcp').toLowerCase() as 'tcp' | 'udp',
        ip: p.IP,
      }));

      // Find primary WebUI port
      let primaryPort = preset?.defaultPort;
      if (!primaryPort) {
        // Look for publicPort mapped to tcp
        const publicTcp = ports.find((p) => p.publicPort && p.type === 'tcp');
        if (publicTcp && publicTcp.publicPort) {
          primaryPort = publicTcp.publicPort;
        } else if (ports.length > 0) {
          primaryPort = ports[0].publicPort || ports[0].privatePort;
        }
      }

      // Construct WebUI URL
      const webPath = preset?.webPath || '';
      let webUrl = '';
      if (primaryPort && primaryPort > 0) {
        webUrl = `http://${unraidHost}:${primaryPort}${webPath}`;
      }

      // Determine state
      const state = (raw.State || 'unknown').toLowerCase() as ContainerState;

      // Extract health status
      let health: ContainerHealth = 'none';
      const statusLower = (raw.Status || '').toLowerCase();
      if (statusLower.includes('(healthy)')) {
        health = 'healthy';
      } else if (statusLower.includes('(unhealthy)')) {
        health = 'unhealthy';
      } else if (statusLower.includes('(health: starting)')) {
        health = 'starting';
      }

      // Icon & category
      const iconUrl = preset
        ? getIconUrl(preset.iconSlug)
        : `https://cdn.jsdelivr.net/gh/walkxcode/dashboard-icons/png/docker.png`;
      const category = preset?.category || 'Tools & Utilities';
      const accentColor = preset?.accentColor || '#38bdf8';
      const description = preset?.description || `Image: ${image}`;

      return {
        id: raw.Id,
        name: preset?.displayName || rawName,
        image,
        state,
        statusText: raw.Status || state,
        health,
        created: raw.Created * 1000,
        ports,
        primaryPort,
        webUrl,
        category,
        iconUrl,
        accentColor,
        description,
      };
    });
  }

  public async getContainerStats(containerId: string): Promise<ContainerStats | null> {
    try {
      // Docker stats endpoint with stream=false returns instantaneous snapshot
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const stats = await this.request<any>(`/containers/${containerId}/stats?stream=false`, 'GET', 3000);

      if (!stats || !stats.cpu_stats) return null;

      // Calculate CPU percent
      let cpuPercent = 0;
      const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - (stats.precpu_stats?.cpu_usage?.total_usage || 0);
      const systemDelta = stats.cpu_stats.system_cpu_usage - (stats.precpu_stats?.system_cpu_usage || 0);
      const onlineCpus = stats.cpu_stats.online_cpus || stats.cpu_stats.cpu_usage.percpu_usage?.length || 1;

      if (systemDelta > 0 && cpuDelta > 0) {
        cpuPercent = Math.round((cpuDelta / systemDelta) * onlineCpus * 1000) / 10;
      }

      // Calculate Memory
      const memoryUsageBytes = stats.memory_stats?.usage || 0;
      const memoryLimitBytes = stats.memory_stats?.limit || 0;
      const memoryPercent = memoryLimitBytes > 0 ? Math.round((memoryUsageBytes / memoryLimitBytes) * 1000) / 10 : 0;

      return {
        cpuPercent,
        memoryUsageBytes,
        memoryLimitBytes,
        memoryPercent,
      };
    } catch {
      return null;
    }
  }

  public async containerAction(containerId: string, action: 'start' | 'stop' | 'restart'): Promise<{ success: boolean; message?: string }> {
    try {
      await this.request(`/containers/${containerId}/${action}`, 'POST', 15000);
      return { success: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      return { success: false, message };
    }
  }

  public async getContainerLogs(containerId: string, tail: number = 100): Promise<string> {
    try {
      const raw = await this.request<string>(`/containers/${containerId}/logs?stdout=1&stderr=1&tail=${tail}`, 'GET', 5000);
      // Clean Docker multiplexed stream header (first 8 bytes per line)
      if (typeof raw === 'string') {
        return raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
      }
      return String(raw);
    } catch (err: unknown) {
      return `Error fetching logs: ${err instanceof Error ? err.message : 'Unknown error'}`;
    }
  }
}

export const dockerClient = new DockerClient();
