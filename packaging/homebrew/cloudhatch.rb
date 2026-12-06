# The formula for the abappi19/homebrew-tap tap (brew install abappi19/tap/cloudhatch).
# packaging/build.sh fills in the version and the checksums from the release's SHA256SUMS.
class Cloudhatch < Formula
  desc "Self-hosted cloud with a web console"
  homepage "https://github.com/abappi19/cloudhatch"
  license "Apache-2.0"
  version "@VERSION@"

  on_macos do
    # On a Mac the node runs in a Lima VM.
    depends_on "lima"
    on_arm do
      url "https://github.com/abappi19/cloudhatch/releases/download/v@VERSION@/cloudhatch-darwin-arm64"
      sha256 "@SHA256_DARWIN_ARM64@"
    end
    on_intel do
      url "https://github.com/abappi19/cloudhatch/releases/download/v@VERSION@/cloudhatch-darwin-x64"
      sha256 "@SHA256_DARWIN_X64@"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/abappi19/cloudhatch/releases/download/v@VERSION@/cloudhatch-linux-arm64"
      sha256 "@SHA256_LINUX_ARM64@"
    end
    on_intel do
      url "https://github.com/abappi19/cloudhatch/releases/download/v@VERSION@/cloudhatch-linux-x64"
      sha256 "@SHA256_LINUX_X64@"
    end
  end

  def install
    bin.install Dir["cloudhatch-*"].first => "cloudhatch"
  end

  service do
    run [opt_bin/"cloudhatch", "serve"]
    environment_variables PATH: std_service_path_env
    keep_alive true
    log_path var/"log/cloudhatch.log"
    error_log_path var/"log/cloudhatch.log"
  end

  test do
    assert_match "Usage: cloudhatch", shell_output("#{bin}/cloudhatch --help")
  end
end
