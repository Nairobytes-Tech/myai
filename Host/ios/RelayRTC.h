// Swift-facing subset of the Go c-archive ABI. Returned buffers use free().
#include <stdint.h>
uint64_t RelayCreate(int remote);
char *RelayAnswer(uint64_t id, const char *offer);
int RelayReady(uint64_t id);
int RelaySend(uint64_t id, int kind, const void *data, int n);
void *RelayReceive(uint64_t id, int *n);
void RelayClose(uint64_t id);
