sudo systemctl stop docker.socket docker containerd
 
sudo rm -rf /mnt/docker/containerd/io.containerd.snapshotter.v1.overlayfs.bak
sudo mv /mnt/docker/containerd/io.containerd.snapshotter.v1.overlayfs /mnt/docker/containerd/io.containerd.snapshotter.v1.overlayfs.bak
sudo rm -rf /mnt/docker/containerd/io.containerd.metadata.v1.bolt.bak
sudo mv /mnt/docker/containerd/io.containerd.metadata.v1.bolt /mnt/docker/containerd/io.containerd.metadata.v1.bolt.bak
sudo rm -rf /mnt/docker/buildkit.bak
sudo mv /mnt/docker/buildkit /mnt/docker/buildkit.bak

sudo systemctl start containerd docker

