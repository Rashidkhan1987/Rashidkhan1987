// Independent integration probe, using the upstream OpenVPN 3 API under MPL-2.0.
// No tunnel, profile secrets, Android permissions, or production app wiring.
#include <jni.h>
#include "ovpncli.hpp"

namespace {
using namespace openvpn::ClientAPI;
class ProbeClient final : public OpenVPNClient {
public:
    void event(const Event&) override {}
    void acc_event(const AppCustomControlMessageEvent&) override {}
    void log(const LogInfo&) override {}
    bool pause_on_connection_timeout() override { return false; }
    void external_pki_cert_request(ExternalPKICertRequest& r) override { r.error = true; }
    void external_pki_sign_request(ExternalPKISignRequest& r) override { r.error = true; }
};
}

// Exercise the C++ ABI and profile parser without creating a network connection.
// Invalid input is deliberate; the test should reject it rather than crash.
extern "C" JNIEXPORT jboolean JNICALL
Java_com_gsport_sakhvpn_lab_NativeProbe_rejectsInvalidProfile(JNIEnv*, jclass) {
    try {
        ProbeClient client;
        Config config;
        config.content = "client\n";
        return client.eval_config(config).error ? JNI_TRUE : JNI_FALSE;
    } catch (...) {
        return JNI_FALSE;
    }
}
