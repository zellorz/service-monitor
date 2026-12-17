import ipaddress


def is_public_host(host: str) -> bool:
    """Return False for hosts that point inside the server's own network.

    Blocks localhost, private and reserved IP addresses (including the cloud
    metadata address 169.254.169.254) and single-label names such as "db" or
    "api", which Docker resolves to internal containers.
    """
    host = host.strip("[]").lower()  # IPv6 addresses come wrapped in brackets
    if host == "localhost" or host.endswith(".localhost"):
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        pass  # not an IP address, so it is a hostname
    return "." in host
